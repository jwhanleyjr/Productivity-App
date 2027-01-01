import {NextResponse} from "next/server";
import {guard} from "../../../../lib/daybook";
import {donorDb} from "../../../../lib/donorDb";
export const POST=guard(async req=>{
 const {household,num,body}=await req.json();
 if(![household,num].every(x=>typeof x==="string"&&/^\d{1,18}$/.test(x))||typeof body!=="string"||!body.trim()||body.length>2000)
  return NextResponse.json(null,{status:400});
 const db=donorDb();
 if(!db)throw Error();
 const {data,error}=await db.rpc("daybook_approve_note",{h:household,num,content:body.trim()});
 if(error)throw error;
 return NextResponse.json({queued:data===true},{status:data===true?202:409});
});
