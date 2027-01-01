import type {gmail_v1} from "googleapis";
type Msg=gmail_v1.Schema$Message;
type Part=gmail_v1.Schema$MessagePart;
export type Cursor={deferred?:string[];retrying?:boolean;anchor?:string;since?:number;page?:string;pending?:string[];next?:string;end?:string};
const blocked=/conani|child welfare|protecci[oó]n infantil|expediente|diagn[oó]stico|medical|m[eé]dico|clinical|salud mental|payroll|n[oó]mina|confidential|confidencial|abuse|abuso|password|verification code/i;
function visible(m:Msg){
 return !m.labelIds?.some(x=>["SPAM","TRASH","DRAFT","CHAT"].includes(x));
}
function header(m:Msg,name:string){
 return m.payload?.headers?.filter(h=>h.name?.toLowerCase()===name).map(h=>h.value||"").join(" ")||"";
}
function decode(s:string){return Buffer.from(s,"base64url").toString("utf8")}
function extract(p:Part):string{
 if(p.filename||p.body?.attachmentId||p.headers?.some(h=>h.name?.toLowerCase()==="content-disposition"&&/^attachment/i.test(h.value||"")))return "";
 if(p.parts?.length){
  const parts=p.parts.map(extract).filter(Boolean);
  return p.mimeType==="multipart/alternative"?parts[0]||"":parts.join("\n");
 }
 if(!p.body?.data||!["text/plain","text/html"].includes(p.mimeType||""))return "";
 const value=decode(p.body.data);
 return p.mimeType==="text/html"?value.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi," ").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim():value;
}
export function inspect(id:string,messages:Msg[],rules:string[]){
 const all=messages.filter(visible).sort((a,b)=>Number(a.internalDate)-Number(b.internalDate));
 const last=all[all.length-1];
 const restricted=!last||all.some(m=>{
  const envelope=["from","to","cc","bcc","reply-to","subject"].map(k=>header(m,k)).join(" ").toLowerCase();
  return !header(m,"from")||blocked.test(envelope)||rules.some(r=>envelope.includes(r)||id===r);
 });
 return {thread_id:id,last_id:last?.id||null,last_at:last?.internalDate?new Date(Number(last.internalDate)).toISOString():null,
 direction:last?(last.labelIds?.includes("SENT")?"sent":"received"):null,
 in_inbox:all.some(m=>m.labelIds?.includes("INBOX")),message_count:all.length,restricted,available:!!last};
}
// Bodies live only for this call. Never serialize them into the checkpoint.
export async function readThread(gmail:gmail_v1.Gmail,id:string,rules:string[]){
 const get=async(full:boolean)=>(await gmail.users.threads.get({userId:"me",id,format:full?"full":"metadata",
 ...(full?{}:{metadataHeaders:["From","To","Cc","Bcc","Reply-To","Subject"]})},{timeout:6000,retry:false})).data.messages||[];
 try{
  const meta=inspect(id,await get(false),rules);
  if(meta.restricted)return meta;
  const messages=await get(true),row=inspect(id,messages,rules);
  if(!row.restricted)for(const m of messages.filter(visible)){
   const body=extract(m.payload||{});
   if(!body.trim()||blocked.test(body))row.restricted=true;
  }
  return row;
 }catch(e){
  if(issue(e).status===404)return inspect(id,[],rules);
  throw e;
 }
}
export function issue(e:unknown){
 const err=e as {code?:number|string;response?:{status?:number;data?:{error?:{errors?:{reason?:string}[]}|string}}};
 const status=Number(err?.response?.status||err?.code)||0;
 const detail=err?.response?.data?.error;
 const reason=typeof detail==="string"?detail:detail?.errors?.[0]?.reason;
 const rate=status===429||/rateLimit|quotaExceeded/i.test(reason||"");
 const auth=status===401||reason==="invalid_grant";
 const retry=!auth&&(rate||status>=500||status===408||!status);
 return {status,retry,rate,error:auth?"Reconnect Google in Settings":rate?"Gmail request limit":status===403?"Google denied access. Check permissions":status?"Gmail returned "+status:"Network or thread processing error"};
}
export async function step(gmail:gmail_v1.Gmail,old:Cursor,rules:string[]){
 let c={...old};
 const me=gmail.users;
 const started=Date.now();
 if(!c.pending?.length&&c.deferred?.length&&!c.since&&!c.page&&c.retrying===undefined){
  c.pending=c.deferred;c.deferred=[];c.retrying=true;
 }
 if(!c.anchor){
  const anchor=(await me.getProfile({userId:"me"})).data.historyId;
  if(!anchor)throw Error();
  c={anchor,since:Math.floor(Date.now()/1000)-30*86400};
 }
 if(!c.pending?.length){
  if(c.since){
   const page=(await me.threads.list({userId:"me",q:"after:"+c.since+" {in:inbox in:sent}",maxResults:10,pageToken:c.page})).data;
   c.pending=(page.threads||[]).map(t=>t.id!).filter(Boolean);
   c.next=page.nextPageToken||undefined;
  }else{
   try{
    const page=(await me.history.list({userId:"me",startHistoryId:c.anchor,pageToken:c.page,maxResults:20})).data;
    if(!page.historyId)throw Error();
    const ids=new Set<string>();
    for(const h of page.history||[]){
     for(const m of h.messages||[])if(m.threadId)ids.add(m.threadId);
     for(const change of [...h.messagesAdded||[],...h.messagesDeleted||[],...h.labelsAdded||[],...h.labelsRemoved||[]])
      if(change.message?.threadId)ids.add(change.message.threadId);
    }
    c.pending=Array.from(ids);c.next=page.nextPageToken||undefined;c.end=page.historyId;
   }catch(e){
    if((e as {code?:number}).code===404)return {items:[],checkpoint:{},finished:false};
    throw e;
   }
  }
 }
 const ids=c.pending.slice(0,5);
 const items=[];
 let failures=0;
 const deferred=new Set<string>(c.deferred||[]);
 for(const id of ids){
  if(Date.now()-started>28000&&items.length)break;
  await new Promise(resolve=>setTimeout(resolve,350));
  try{
   items.push(await readThread(gmail,id,rules));
   deferred.delete(id);
  }catch(e){
   const problem=issue(e);
   if(problem.rate||[401,403].includes(problem.status))throw e;
   // Revisit individual failures separately; never call these threads reviewed.
   deferred.add(id);
   if(!c.retrying&&ids.length>=3&&++failures>=3&&!items.length)throw e;
  }
  c.pending=c.pending.slice(1);
 }
 c.deferred=Array.from(deferred);
 if(c.pending.length)return {items,checkpoint:c,finished:false};
 if(c.retrying)return {items,checkpoint:{anchor:c.anchor,deferred:c.deferred,retrying:false},finished:false,retried:true};
 if(c.next)return {items,checkpoint:{anchor:c.anchor,since:c.since,page:c.next,deferred:c.deferred,retrying:c.retrying},finished:false};
 return {items,checkpoint:{anchor:c.end||c.anchor,deferred:c.deferred},finished:!c.since&&(!deferred.size||c.retrying===false)};
}
export function pilotMail(id:string,messages:Msg[],rules:string[]){
 const row=inspect(id,messages,rules);
 if(row.restricted)return null;
 const all=messages.filter(visible).sort((a,b)=>Number(a.internalDate)-Number(b.internalDate));
 const redact=(s:string)=>s.replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+|(?:\+?\d[\d ().-]*){7,}/gi,"[removed]").replace(/\s+/g," ").trim();
 const items=all.map((m,i)=>{
  const body=extract(m.payload||{});
  const subject=header(m,"subject");
  if(!body.trim()||!m.id||blocked.test(body)||/\b(PIA|NNA|menor(?:es)?|expedientes?|passport|c[eé]dula|diagnosis|patient|paciente|safeguarding|bank account|one.time code|child protection|psycholog\w*|psico\w+)\b/i.test(subject+" "+body))return null;
  return {number:i+1,day:new Date(Number(m.internalDate)).toLocaleDateString("sv-SE",{timeZone:"America/Santo_Domingo"}),by:m.labelIds?.includes("SENT")?"John":"Other",subject:redact(subject),text:redact(body.split(/\n\s*(?:On [^\n]+ wrote:|El [^\n]+ escribió:|> |-----Original Message-----)/i)[0])};
 });
 if(items.some(x=>!x?.text)||JSON.stringify(items).length>24000)return null;
 return {last:row.last_id,ids:all.map(m=>m.id!),items:items as NonNullable<typeof items[number]>[]};
}
