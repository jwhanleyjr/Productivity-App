import {NextResponse} from "next/server";
import {google} from "googleapis";
import {accounts,client,db,guard} from "../../../../lib/daybook";
import {step,issue} from "../../../../lib/emailSync";
export const dynamic="force-dynamic";
export const maxDuration=60;
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status});
async function state(id:string){
 const s=db();
 const [sync,prefs,threads,restricted]=await Promise.all([
 s.from("email_sync_state").select("cursor_data,revision,synced_at").eq("account_id",id).maybeSingle(),
 s.from("email_preferences").select("exclusions").eq("account_id",id).maybeSingle(),
 s.from("email_threads").select("thread_id",{count:"exact",head:true}).eq("account_id",id).eq("available",true),
 s.from("email_threads").select("thread_id",{count:"exact",head:true}).eq("account_id",id).eq("available",true).eq("restricted",true)]);
 if(sync.error||prefs.error||threads.error||restricted.error)throw Error();
 return {cursor:sync.data?.cursor_data||{},revision:sync.data?.revision||0,synced:sync.data?.synced_at,
 rules:prefs.data?.exclusions||[],count:threads.count,restricted:restricted.count};
}
export const GET=guard(async(_,uid)=>reply(await Promise.all((await accounts(uid)).map(async a=>{
 const {cursor,revision,...info}=await state(a.id);
 const {data,error}=await db().from("email_threads").select("thread_id,last_at,direction").eq("account_id",a.id).eq("restricted",true).eq("available",true).order("last_at",{ascending:false}).limit(100);
 if(error)throw error;
 return {email:a.email,...info,privateRows:data,deferred:cursor.deferred?.length||0};
}))));
export const POST=guard(async(req,uid)=>{
 const {email,action,exclude}=await req.json();
 const a=(await accounts(uid)).find(x=>x.email===email);
 if(!a)return reply(null,403);
 const s=await state(a.id);
 const base={a:a.id,expected:s.revision};
 async function save(payload:object){
  const {data,error}=await db().rpc("email_checkpoint",{...base,...payload});
  if(error)throw error;
  return data===true;
 }
 if(action==="rules"){
  if(typeof exclude!=="string"||exclude.length>3000)return reply(null,400);
  const rules=Array.from(new Set(exclude.toLowerCase().split(/[\n,]+/).map(x=>x.trim()).filter(Boolean)));
  if(rules.some(x=>x.length>250))return reply(null,400);
  return await save({items:[],checkpoint:{},finished:false,rules})?reply({finished:true}):reply(null,409);
 }
 if(action!=="sync")return reply(null,400);
 let stage="Google connection";
 try{
  const gmail=google.gmail({version:"v1",auth:await client(a.id)});
  stage="Gmail read";
  const page=await step(gmail,s.cursor,s.rules);
  stage="Save checkpoint";
  const {items,checkpoint,finished}=page;
  const deferred=("deferred" in checkpoint?checkpoint.deferred?.length:0)||0;
  if(!await save({items,checkpoint,finished:finished&&!deferred}))return reply(null,409);
  return reply({finished,processed:items.length,deferred});
 }catch(e){
  const problem=issue(e);
  const error=stage==="Gmail read"?problem.error:stage+" failed";
  console.warn("Mail sync",stage,problem.status,problem.retry);
  return reply({error,retry:problem.retry,rate:problem.rate},503);
 }
});