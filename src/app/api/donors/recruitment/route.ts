import {NextResponse} from "next/server";
import {guard} from "../../../../lib/daybook";
import {donorDb} from "../../../../lib/donorDb";
export const dynamic="force-dynamic";
export const POST=guard(async req=>{
 const db=donorDb();
 if(!db)throw Error();
 const payload=await req.json();
 if(!payload||Array.isArray(payload)||typeof payload!=="object"||JSON.stringify(payload).length>8000)
   return NextResponse.json({error:"Invalid form."},{status:400});
 if(Object.keys(payload).length){
   if(typeof payload.messenger!=="boolean"||Object.entries(payload).some(([k,v])=>k!=="messenger"&&typeof v!=="string"))
     return NextResponse.json({error:"Invalid fields."},{status:400});
   if(payload.facebook&&!/^https:\/\/(?:[\w-]+\.)*(?:facebook\.com|messenger\.com|m\.me|fb\.com)\//i.test(payload.facebook))
     return NextResponse.json({error:"Use an https:// Facebook or Messenger profile link."},{status:400});
 }
 const {data,error}=await db.rpc("daybook_recruitment",{payload});
 if(error)throw error;
 return NextResponse.json(data,{status:data.error?409:200});
});
