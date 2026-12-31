import {NextResponse} from "next/server";
import {guard} from "../../../../lib/daybook";
import {donorDb} from "../../../../lib/donorDb";
export const dynamic="force-dynamic";

// Keep name, email and phone queries out of URL logs.
export const POST=guard(async req=>{
 const {term="",household=null,page=0}=await req.json();
 if(typeof term!=="string"||term.length>100||!Number.isInteger(page)||page<0||page>10000||
   (household!==null&&(typeof household!=="string"||!/^\d{1,18}$/.test(household))))
   return NextResponse.json(null,{status:400});
 const db=donorDb();
 if(!db)throw Error();
 const {data,error}=await db.rpc("daybook_directory",{term:/^[+()\d .-]+$/.test(term)?term.replace(/\D/g,""):term,household,page_no:page});
 if(error)throw error;
 return NextResponse.json(data,{status:data?200:404});
});
