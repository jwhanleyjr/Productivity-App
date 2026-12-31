import {NextResponse} from "next/server";
import {guard} from "../../../../lib/daybook";
import {donorDb} from "../../../../lib/donorDb";
export const dynamic="force-dynamic";

export const GET=guard(async()=>{
 const db=donorDb();
 if(!db)throw Error();
 const {data,error}=await db.rpc("daybook_relationships");
 if(error)throw error;
 return NextResponse.json(data);
});

export const POST=guard(async req=>{
 const db=donorDb();
 if(!db)throw Error();
 const {id,day,decision,target,source,destination,kind}=await req.json();
 if(decision==="distinct"){
   if(![id,target].every(v=>typeof v==="string"&&/^\d{1,18}$/.test(v))||id===target||
      typeof day!=="string"||!/^\d{4}-\d\d-\d\d$/.test(day)||
      typeof source!=="string"||typeof destination!=="string"||
      !["Family","Organization contact","Other shared contact"].includes(kind))
     return NextResponse.json({ok:false},{status:400});
   const {data,error}=await db.rpc("daybook_confirm_pair",{src:id,dest:target,kind,review_day:day,src_label:source,dest_label:destination});
   if(error)throw error;
   return NextResponse.json({ok:data===true},{status:data===true?200:409});
 }
 if(typeof id!=="string"||!/^\d{1,18}$/.test(id)||!["later","skip","contacted","undo"].includes(decision))
   return NextResponse.json({ok:false},{status:400});
 const {data,error}=await db.rpc("daybook_relationships");
 if(error)throw error;
 if(day!==data.day||!data.items.some((p:{id:string})=>p.id===id))
   return NextResponse.json({ok:false},{status:409});
 const resume=new Date(day+"T00:00:00Z");
 const days=decision==="later"?3:decision==="skip"?7-(resume.getUTCDay()+6)%7:30;
 resume.setUTCDate(resume.getUTCDate()+days);
 const table=db.from("daybook_followups");
 const result=decision==="undo"?await table.delete().eq("household",id):
   await table.upsert({household:id,decision,resume_on:resume.toISOString().slice(0,10),updated_at:new Date().toISOString()});
 if(result.error)throw result.error;
 return NextResponse.json({ok:true});
});
