import {NextResponse} from "next/server";
import {google} from "googleapis";
import {accounts,client,db,guard,hash,owner} from "../../../../lib/daybook";
import {pilotMail} from "../../../../lib/emailSync";
import {instruction,parseResult} from "../../../../lib/mailPilot";
export const dynamic="force-dynamic";
export const maxDuration=60;
const respond=(v:unknown,status=200)=>NextResponse.json(v,{status});
const error=(error:string,status=409)=>respond({error},status);
export const GET=guard(async(_,uid)=>{
 const s=db(),list=await accounts(uid);
 const {data:done,error:e}=await s.from("email_assessments").select("account_id,thread_id,last_id,summary").in("account_id",list.map(a=>a.id));
 if(e||!done)throw Error();
 const batches=await Promise.all(list.map(async a=>{
  const picked=done.filter(d=>d.account_id===a.id);
  const source=a.email===owner?"Personal":"Ministry";
  const query=()=>s.from("email_threads").select("thread_id,last_id,last_at,direction").eq("account_id",a.id).eq("available",true).eq("restricted",false);
  const rows=await Promise.all(["received","sent"].map(async direction=>{
   const {data,error}=await query().eq("direction",direction).order("last_at",{ascending:false}).limit(50);
   if(error)throw error;
   return data.filter(t=>!picked.some(p=>p.thread_id===t.thread_id)).slice(0,direction==="sent"?4:12);
  }));
  const previous=picked.length?await query().in("thread_id",picked.map(d=>d.thread_id)):{data:[],error:null};
  if(previous.error)throw previous.error;
  return [...previous.data||[],...rows.flat()].map(t=>{
   const saved=picked.find(d=>d.thread_id===t.thread_id);
   return {source,email:a.email,id:t.thread_id,at:t.last_at,direction:t.direction,stale:!!saved&&saved.last_id!==t.last_id,result:saved&&saved.last_id===t.last_id?JSON.parse(saved.summary):null};
  });
 }));
 return respond({rows:batches.flat(),count:done.length});
});
export const POST=guard(async(req,uid)=>{
 const {email,id,approve}=await req.json();
 const a=(await accounts(uid)).find(x=>x.email===email);
 if(!a||typeof id!=="string"||!id||id.length>128)return error("Invalid selection",400);
 const s=db();
 const row=await s.from("email_threads").select("last_id").eq("account_id",a.id).eq("thread_id",id).eq("available",true).eq("restricted",false).maybeSingle();
 if(!row.data)return error("Not eligible. Sync again.");
 const prefs=await s.from("email_preferences").select("exclusions").eq("account_id",a.id).maybeSingle();
 if(prefs.error)throw Error();
 const gmail=google.gmail({version:"v1",auth:await client(a.id)});
 const thread=await gmail.users.threads.get({userId:"me",id,format:"full"},{timeout:15000});
 const mail=pilotMail(id,thread.data.messages||[],prefs.data?.exclusions||[]);
 if(!mail)return error("Private, unreadable or too long. Review in Gmail instead.");
 if(mail.last!==row.data.last_id)return error("Conversation changed. Sync first.");
 const input={today:new Date().toLocaleDateString("sv-SE",{timeZone:"America/Santo_Domingo"}),messages:mail.items};
 const fingerprint=hash(JSON.stringify([uid,a.id,id,mail.ids,input]));
 if(!approve)return respond({input,fingerprint});
 if(approve!==fingerprint)return error("Preview changed. Review again.");
 const existing=await s.from("email_assessments").select("account_id,thread_id").in("account_id",(await accounts(uid)).map(x=>x.id));
 if(existing.error)throw existing.error;
 if(existing.data.length>=20||existing.data.some(d=>d.account_id===a.id&&d.thread_id===id))return error("Already reviewed or pilot full.");
  const token=(process.env.VERCEL==="1"&&req.headers.get("x-vercel-oidc-token"))||process.env.VERCEL_OIDC_TOKEN||process.env.AI_GATEWAY_API_KEY;
 if(!token)return error("AI Gateway unavailable",503);
 try{
  const res=await fetch("https://ai-gateway.vercel.sh/v1/chat/completions",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
   body:JSON.stringify({model:"openai/gpt-4.1-mini",max_tokens:900,response_format:{type:"json_object"},messages:[{role:"system",content:instruction},{role:"user",content:JSON.stringify(input)}]}),cache:"no-store",signal:AbortSignal.timeout(25000)});
  if(!res.ok)return error("AI Gateway returned "+res.status,503);
  const result=parseResult((await res.json()).choices[0].message.content,mail.items);
  const {data,error:e}=await s.rpc("daybook_pilot_save",{u:uid,a:a.id,t:id,m:mail.last,kind:result.category,details:JSON.stringify(result),due:result.due,promises:result.promises.map((p:{source:number})=>({...p,source:mail.ids[p.source-1]}))});
  if(e||!data)return error("Could not confirm save. Refresh before retrying.");
  return respond({saved:true});
 }catch{return error("No usable AI response. Check Gmail manually.",502)}
});