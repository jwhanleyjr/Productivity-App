import {NextResponse} from "next/server";
import {guard} from "../../../../lib/daybook";
import {donorDb} from "../../../../lib/donorDb";
export const dynamic="force-dynamic";

function monday(now:Date){
 const d=new Date(now.toLocaleDateString("sv-SE",{timeZone:"America/Santo_Domingo"})+"T00:00:00Z");
 d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
 return d.toISOString().slice(0,10);
}

export const GET=guard(async()=>{
 const db=donorDb();
 if(!db)throw Error();
 const week=monday(new Date());
 const q=await db.from("weekly_call_queue").select("account_id,status,completed_at,rule_name").eq("week_start",week).in("status",["assigned","completed"]).order("assigned_at");
 if(q.error)throw q.error;
 if(!q.data.length)return NextResponse.json({week,calls:[]});
 const people=await db.from("constituents").select("account_id,household_id,full_name,status,phone,email,do_not_call").in("account_id",q.data.map(r=>r.account_id));
 if(people.error)throw people.error;
 const rows=people.data;
 const seen=new Set<string>();
 const calls=await Promise.all(q.data.sort((a,b)=>Number(!!a.completed_at||a.status==="completed")-Number(!!b.completed_at||b.status==="completed")).map(async r=>{
   const p=rows.find(x=>x.account_id===r.account_id);
   const id=String(p?.household_id||r.account_id);
   if(seen.has(id))return null;
   seen.add(id);
   const family=p?.household_id?await db.from("constituents").select("account_id,full_name").eq("household_id",p.household_id).eq("status","Active"):{data:[],error:null};
   if(family.error)throw family.error;
   const ids=Array.from(new Set([r.account_id,...family.data.map(m=>m.account_id),p?.household_id].filter(Boolean)));
   const [log,gifts,contacts,phones]=await Promise.all([
     db.from("daybook_call_log").select("request_id,recorded_at,outcome,note,daybook_outbox(status)").eq("account_id",r.account_id).order("recorded_at",{ascending:false}).limit(1),
     db.from("real_gifts").select("gift_date,amount").in("account_id",ids).gt("amount",0).order("gift_date",{ascending:false}).limit(3),
     db.from("interactions_min").select("interaction_date,channel").in("account_id",ids).not("interaction_date","is",null).order("interaction_date",{ascending:false}).limit(1),
     db.from("donor_contact_status").select("last_call_date").in("account_id",ids).not("last_call_date","is",null).order("last_call_date",{ascending:false}).limit(1)
   ]);
   const last=contacts.data?.[0], date=phones.data?.[0]?.last_call_date?.slice(0,10);
   const contact=date&&(!last||date>last.interaction_date.slice(0,10))?date+" · Phone":last?last.interaction_date.slice(0,10)+" · "+(last.channel||"Contact"):null;
   const hold=p?.do_not_call!==false?"Do not call":p?.status!=="Active"?"Verify contact status":null;
   if(log.error)throw log.error;
   return {id,account:String(r.account_id),latest:log.data[0]?{...log.data[0],sync:[log.data[0].daybook_outbox].flat()[0]?.status}:null,name:p?.full_name||"Account "+r.account_id,done:!!r.completed_at||r.status==="completed",
    others:family.data.filter(m=>m.account_id!==r.account_id).map(m=>m.full_name).filter(Boolean),
    reason:r.rule_name==="recurring_quarterly"?"Recurring donor · quarterly check-in":"Donor follow-up",
    phone:hold?null:p?.phone,hold,email:p?.email,gifts:gifts.data,contact,partial:!!(contacts.error||phones.error)};
 }));
 return NextResponse.json({week,calls:calls.filter(Boolean)});
});

export const POST=guard(async request=>{
 const db=donorDb();
 if(!db)throw Error();
 const body=await request.json();
 if(body.action==="approve"||body.action==="cancel"){
   const id=body.request;
   if(typeof id!=="string"||!/^[a-f0-9-]{36}$/.test(id))return NextResponse.json({ok:false},{status:400});
   const log=await db.from("daybook_call_log").select("account_id,week_start").eq("request_id",id).single();
   if(log.error||String(log.data.account_id)!==body.account)return NextResponse.json({ok:false},{status:409});
   const out=db.from("daybook_outbox");
   const result=body.action==="approve"?await out.insert({request_id:id}).select("status").single():
     await out.update({status:"cancelled"}).eq("request_id",id).eq("status","approved").select("status").single();
   if(result.error)return NextResponse.json({ok:false},{status:409});
   return NextResponse.json({ok:true,status:result.data.status});
 }
 const {account,week,key,outcome,note}=body;
 if(typeof account!=="string"||!/^\d{1,18}$/.test(account)||week!==monday(new Date())||
    typeof key!=="string"||!/^[0-9a-f-]{36}$/.test(key)||typeof note!=="string"||note.length>2000||
    !["Spoke with donor","Left voicemail","No answer"].includes(outcome)||
    Object.keys(body).some(k=>!["account","week","key","outcome","note"].includes(k)))
   return NextResponse.json({ok:false},{status:400});
 const {data,error}=await db.rpc("daybook_record_call",{a:account,w:week,k:key,o:outcome,n:note.trim()});
 if(error)throw error;
 return NextResponse.json({ok:data===true},{status:data?200:409});
});
