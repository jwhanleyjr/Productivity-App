import {NextResponse} from "next/server";
import {google} from "googleapis";
import {accounts,client,db,guard,owner} from "../../../../lib/daybook";
import {pilotMail,inspect,issue} from "../../../../lib/emailSync";
import {instruction,parseResult,routineNotice,retrySeconds} from "../../../../lib/mailPilot";
export const dynamic="force-dynamic";
export const maxDuration=60;
const respond=(v:unknown,status=200)=>NextResponse.json(v,{status});
const error=(error:string,status=409)=>respond({error},status);

export const GET=guard(async(_,uid)=>{
 const s=db(),list=await accounts(uid);
 const groups=await Promise.all(list.map(async a=>{
  const run=await s.from("email_reviews").select("started,finished,position_data").eq("account_id",a.id).maybeSingle();
  if(run.error)throw run.error;
  const rows=[];
  for(let offset=0;;offset+=300){
   const q=await s.from("email_threads").select("thread_id,last_id,last_at,direction,restricted,review_status,email_assessments(last_id,summary)").eq("account_id",a.id).not("review_status","is",null).order("thread_id").range(offset,offset+299);
   if(q.error)throw q.error;
   for(const t of q.data){
    const saved=Array.isArray(t.email_assessments)?t.email_assessments[0]:t.email_assessments;
    const result=!t.restricted&&t.review_status==="reviewed"&&saved?.last_id===t.last_id&&saved?.summary?JSON.parse(saved.summary):null;
    rows.push({source:a.email===owner?"Personal":"Ministry",email:a.email,id:t.thread_id,at:t.last_at,direction:t.direction,result,status:t.restricted?"Private":result?"Reviewed":t.review_status==="failed"?"Check manually":"Changed"});
   }
   if(q.data.length<300)break;
  }
  return {email:a.email,rows,finished:run.data?.finished,started:run.data?.started,counts:run.data?.position_data?.counts||{}};
 }));
 return respond(groups);
});
export const POST=guard(async(req,uid)=>{
 const {email,start,mode}=await req.json();
 if(mode!=="full-inbox")return error("Refresh Daybook first.");
 const found=(await accounts(uid)).find(x=>x.email===email);
 if(!found)return error("Unknown account",403);
 const a=found;
 const s=db(),table=()=>s.from("email_reviews");
 if(start){
  const {error:e}=await table().upsert({account_id:a.id},{onConflict:"account_id",ignoreDuplicates:true});
  if(e)throw e;
  const reset=await table().update({run_id:crypto.randomUUID(),started:new Date().toISOString(),finished:null,position_data:{},busy_until:null,revision:0}).eq("account_id",a.id).not("finished","is",null);
  if(reset.error)throw reset.error;
 }
 const now=Date.now();
 const claim=await table().update({busy_until:new Date(now+75000).toISOString()}).eq("account_id",a.id).is("finished",null).or("busy_until.is.null,busy_until.lt."+new Date(now).toISOString()).select().maybeSingle();
 if(claim.error)throw claim.error;
 const run=claim.data;
 if(!run)return error("Review busy or finished. Refresh and resume in a minute.");
 const pos=run.position_data as {page?:string;pending?:string[];counts?:Record<string,number>;attempt?:number;recovered?:boolean};
 let saved=false;
 let retrying=false;
 const finish=async(item:object|null,status:string,assessment:object|null=null,promises:unknown[]=[])=>{
  if(item&&status==="failed"&&!pos.attempt){
   pos.attempt=1;
   retrying=true;
   item=null; // Persist the same cursor for one bounded second attempt.
  }
  if(item){
   pos.pending?.shift();pos.attempt=0;
   const counts=pos.counts||{};counts[status]=(counts[status]||0)+1;pos.counts=counts;
  }
  const complete=!pos.pending?.length&&!pos.page;
  const out=await s.rpc("save_mail_review",{a:a.id,r:run.run_id,v:run.revision,pos,complete,item:item?{...item,status}:null,assessment,promises});
  if(out.error||!out.data)throw Error();
  saved=true;
  return respond({finished:complete,retrying,counts:pos.counts||{}});
 }
 try{
  const gmail=google.gmail({version:"v1",auth:await client(a.id)});
  if(!pos.pending?.length){
   const since=Math.floor(Date.parse(run.started)/1000)-30*86400;
   const page=(await gmail.users.threads.list({userId:"me",q:"{in:inbox (in:sent after:"+since+")}",pageToken:pos.page,maxResults:50},{timeout:10000})).data;
   pos.pending=(page.threads||[]).map(t=>t.id!).filter(Boolean);
   pos.page=page.nextPageToken||undefined;
  }
  if(!pos.recovered){
   if(pos.counts?.failed){
    const failed:string[]=[];
    for(let offset=0;;offset+=300){
     const q=await s.from("email_threads").select("thread_id").eq("account_id",a.id).eq("review_run",run.run_id).eq("review_status","failed").order("thread_id").range(offset,offset+299);
     if(q.error)throw q.error;
     failed.push(...q.data.map(t=>t.thread_id));
     if(q.data.length<300)break;
    }
    pos.pending=Array.from(new Set([...failed,...pos.pending]));
    pos.counts.failed=Math.max(0,pos.counts.failed-failed.length);
    pos.attempt=0;
   }
   pos.recovered=true;
  }
  const id=pos.pending[0];
  if(!id)return await finish(null,"");
  const prefs=await s.from("email_preferences").select("exclusions").eq("account_id",a.id).maybeSingle();
  if(prefs.error)throw prefs.error;
  const rules=prefs.data?.exclusions||[];
  const get=async(full:boolean)=>(await gmail.users.threads.get({userId:"me",id,format:full?"full":"metadata",...(full?{}:{metadataHeaders:["From","To","Cc","Bcc","Reply-To","Subject"]})},{timeout:9000,retry:false})).data.messages||[];
  let messages;
  try{messages=await get(false)}catch(e){if(issue(e).status!==404)throw e;return await finish(inspect(id,[],rules),"private")}
  const meta=inspect(id,messages,rules);
  if(meta.restricted)return await finish(meta,"private");
  const prev=await s.from("email_assessments").select("last_id,reviewed_at").eq("account_id",a.id).eq("thread_id",id).maybeSingle();
  if(prev.error)throw prev.error;
  const today=new Date().toLocaleDateString("sv-SE",{timeZone:"America/Santo_Domingo"});
  let full;
  try{full=await get(true)}catch(e){
   const p=issue(e);
   if(p.rate||[401,403].includes(p.status))throw e;
   return await finish(meta,"failed");
  }
  const mail=pilotMail(id,full,rules),row=inspect(id,full,rules);
  if(!mail)return await finish({...row,restricted:true},"private");
  if(prev.data?.last_id===mail.last&&new Date(prev.data.reviewed_at).toLocaleDateString("sv-SE",{timeZone:"America/Santo_Domingo"})===today)return await finish(row,"reviewed");
  const notice=routineNotice(full.find(m=>m.id===mail.last)?.payload?.headers?.find(h=>h.name?.toLowerCase()==="from")?.value||"",mail.items);
  if(notice)return await finish(row,"reviewed",notice);
  const input={today,messages:mail.items};
  const token=(process.env.VERCEL==="1"&&req.headers.get("x-vercel-oidc-token"))||process.env.VERCEL_OIDC_TOKEN||process.env.AI_GATEWAY_API_KEY;
 if(!token)return error("AI Gateway unavailable",503);
 let result;
 try{
  const res=await fetch("https://ai-gateway.vercel.sh/v1/chat/completions",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
   body:JSON.stringify({model:"openai/gpt-4.1-mini",max_tokens:900,response_format:{type:"json_object"},messages:[{role:"system",content:instruction},{role:"user",content:JSON.stringify(input)}]}),cache:"no-store",signal:AbortSignal.timeout(25000)});
  if(res.status===429)return respond({error:"AI rate limit",retryAfter:retrySeconds(res.headers.get("retry-after"))},429);
  if(!res.ok)return error("AI Gateway returned "+res.status,res.status>=500?503:400);
  result=parseResult((await res.json()).choices[0].message.content,mail.items);

  }catch{
   return await finish(row,"failed");
  }
  return await finish(row,"reviewed",result,result.promises.map((p:{source:number})=>({...p,source:mail.ids[p.source-1]})));
 }catch(e){
  const problem=issue(e);
  if(problem.rate)return error(problem.error,429);
  return error(problem.status?problem.error:"Review interrupted. Progress saved.",503);
 }finally{
  if(!saved)await table().update({busy_until:null}).eq("account_id",a.id).eq("run_id",run.run_id).eq("revision",run.revision);
 }
});