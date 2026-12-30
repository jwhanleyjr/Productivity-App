import {NextResponse} from "next/server";
import {google} from "googleapis";
import {accounts,client,guard} from "../../../../lib/daybook";

export const POST=guard(async (request,uid)=>{
  const invalid=()=>NextResponse.json({error:"Invalid task selection."},{status:400});
  if(request.headers.get("content-type")!=="application/json")return invalid();
  const body=await request.json().catch(()=>null);
  if(typeof body?.id!=="string")return invalid();
  const parts=body.id.split("/");
  if(parts.length!==3||parts.some((v:string)=>!/^[-_a-zA-Z0-9=]{1,512}$/.test(v)))return invalid();
  const [accountId,tasklist,task]=parts;
  const account=(await accounts(uid)).find(a=>a.id===accountId);
  if(!account)return NextResponse.json({error:"Account not connected."},{status:403});
  const api=google.tasks({version:"v1",auth:await client(account.id)});
  try{
    const {data}=await api.tasks.patch({tasklist,task,requestBody:{status:"completed"},fields:"id,status"});
    if(data.id===task&&data.status==="completed")return NextResponse.json({completed:true,id:body.id});
  }catch{
    // Never return Google request details or credentials to the browser.
  }
  return NextResponse.json({error:"Completion not confirmed. Refresh to check Google Tasks."},{status:502});
});
