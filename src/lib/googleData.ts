import {NextResponse} from "next/server";
import {google,calendar_v3,tasks_v1} from "googleapis";
import {db,accounts,client,owner,guard,fail} from "./daybook";
import {reply,localDay,pages} from "./unified";

export const overview=guard(async(_,uid)=>{
 const list=await accounts(uid);
 const day=localDay(),timeMin=day+"T00:00:00-04:00";
 const timeMax=new Date(Date.parse(timeMin)+86400000).toISOString();
 const warnings:string[]=[];
 const events=new Map<string,{title:string,start:string,end:string,model:boolean,allowed:boolean,sources:string[]}>();
 const tasks:{id:string,title:string,list:string,due:string,source:string,hasChildren:boolean,parent:string}[]=[];
 const mail:(NonNullable<ReturnType<typeof reply>>&{source:string,url:string})[]=[];
 const sources=list.map(a=>({email:a.email,name:a.email===owner?"Personal":"Ministry"}));
 const calendars=await rows(uid).catch(()=>{warnings.push("Calendar settings unavailable");return []});
 async function attempt(label:string,work:()=>Promise<void>){
 try{await work()}catch(e){
 const err=e as {code?:number,response?:{status?:number,data?:{error?:{errors?:{reason?:string}[]}}}};
 const reason=err.response?.data?.error?.errors?.[0]?.reason;
 const status=err.response?.status||err.code;
 warnings.push(label+(reason==="accessNotConfigured"?": enable the Google API":status===401||status===403?": check permissions or reconnect":": unavailable; retry"));
 }
 }
 await Promise.all(list.map(async(a,i)=>{
 const source=sources[i].name;
 await attempt(source+" connection",async()=>{
 const auth=await client(a.id);
 const cal=google.calendar({version:"v3",auth});
 const todo=google.tasks({version:"v1",auth});
 const gmail=google.gmail({version:"v1",auth});
 const enabled=calendars.filter(c=>c.account_id===a.id&&["model_week","actual"].includes(c.role));
 await Promise.all([
 ...enabled.map(c=>attempt(source+" calendar: "+c.name,async()=>{
 const items=await pages<calendar_v3.Schema$Event>(async pageToken=>(await cal.events.list({calendarId:c.google_id,timeMin,timeMax,singleEvents:true,orderBy:"startTime",pageToken,maxResults:250})).data);
 for(const e of items){
 const start=e.start?.dateTime||e.start?.date,end=e.end?.dateTime||e.end?.date;
 if(!start||!end||e.status==="cancelled"||e.attendees?.some(x=>x.self&&x.responseStatus==="declined"))continue;
 const model=c.role==="model_week";
 const key=[model,e.iCalUID||e.id,Date.parse(start)].join("/");
 const prior=events.get(key);
 if(prior){if(!prior.sources.includes(source))prior.sources.push(source);continue}
 events.set(key,{start,end,title:e.summary||"Busy",model,allowed:model&&!!e.description?.includes("tasks=allow"),sources:[source]});
 }
 })),
 attempt(source+" Tasks",async()=>{
 const lists=await pages<tasks_v1.Schema$TaskList>(async pageToken=>(await todo.tasklists.list({maxResults:100,pageToken})).data);
 for(const l of lists){
 if(!l.id)continue;
 const tasklist=l.id;
 await attempt(source+" tasks: "+l.title,async()=>{
 const items=await pages<tasks_v1.Schema$Task>(async pageToken=>(await todo.tasks.list({tasklist,pageToken,maxResults:100,showCompleted:false,showAssigned:true} as tasks_v1.Params$Resource$Tasks$List)).data);
 for(const t of items){
 if(!t.id||t.deleted||t.status==="completed")continue;
 tasks.push({hasChildren:items.some(child=>child.parent===t.id&&!child.deleted&&child.status!=='completed'),id:[a.id,tasklist,t.id].join("/"),title:t.title||"Untitled",list:l.title||"Tasks",due:t.due?.slice(0,10)||"",source,parent:t.parent?items.find(x=>x.id===t.parent)?.title||"Subtask":""});
 }
 });
 }
 }),
 attempt(source+" Gmail",async()=>{
 const {data}=await gmail.users.threads.list({userId:"me",q:"in:inbox newer_than:14d -category:promotions -category:social",maxResults:40});
 const threads=data.threads||[];
 if(data.nextPageToken)warnings.push(source+": showing newest 40 eligible threads");
 let skipped=0;
 for(let j=0;j<threads.length;j+=5){
 await Promise.all(threads.slice(j,j+5).map(async t=>{
 if(!t.id)return;
 try{
 const thread=await gmail.users.threads.get({userId:"me",id:t.id,format:"metadata",metadataHeaders:["From","Subject","List-Unsubscribe","Auto-Submitted","Precedence"],fields:"messages(internalDate,labelIds,snippet,payload/headers)"});
 const item=reply(thread.data.messages||[],list.map(x=>x.email));
 if(item)mail.push({...item,source,url:"https://mail.google.com/mail/u/?authuser="+encodeURIComponent(a.email)+"#all/"+t.id});
 }catch{skipped++}
 }));
 }
 if(skipped)warnings.push(source+": "+skipped+" threads could not be checked");
 })
 ]);
 });
 }));
 return NextResponse.json({day,sources,warnings,events:Array.from(events.values()).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)),
 tasks:tasks.sort((a,b)=>(a.due||"9999").localeCompare(b.due||"9999")),
 mail:mail.sort((a,b)=>a.priority-b.priority||b.when-a.when)});
});

async function rows(uid:string){
 const {data,error}=await db().from("calendars").select("*").eq("user_id",uid).order("name");
 if(error||!data)throw Error();
 return data;
}
async function settings(uid:string){
 return NextResponse.json({calendars:(await rows(uid)).map(c=>({calendar_id:c.id,calendar_name:c.name,access_role:c.access_role,calendar_role:c.role==="model_week"?"time_block":c.role==="actual"?"real":"ignore",sync_enabled:["model_week","actual"].includes(c.role)}))});
}
export const get=guard((_,uid)=>settings(uid));
export const init=guard(async(_,uid)=>{
 const existing=await rows(uid);
 const best=new Map<string,{account_id:string,name:string,google_id:string,access_role:string,rank:number,role:string}>();
 for(const a of await accounts(uid)){
 const api=google.calendar({version:"v3",auth:await client(a.id)});
 const all=await pages<calendar_v3.Schema$CalendarListEntry>(async pageToken=>(await api.calendarList.list({pageToken,maxResults:250})).data);
 for(const c of all){
 if(!c.id)continue;
 const rank=c.primary?4:c.accessRole==="owner"?3:c.accessRole==="writer"?2:1;
 if((best.get(c.id)?.rank||0)>=rank)continue;
 const role=c.id===process.env.TIMEBLOCK_CALENDAR_ID||c.summary==="Time Blocking"?"model_week":c.primary?"actual":"ignore";
 best.set(c.id,{account_id:a.id,name:c.summary||c.id,google_id:c.id,access_role:c.accessRole||"reader",role,rank});
 }
 }
 for(const item of Array.from(best.values())){
 const {rank,role,...info}=item;
 const prior=existing.find(c=>c.google_id===info.google_id);
 const result=prior?await db().from("calendars").update(info).eq("user_id",uid).eq("id",prior.id):
 await db().from("calendars").upsert({...info,user_id:uid,role},{onConflict:"account_id,google_id",ignoreDuplicates:true});
 if(result.error)throw Error();
 }
 return settings(uid);
});
export const save=guard(async(r,uid)=>{
 const {updates}=await r.json();
 const existing=await rows(uid);
 if(!Array.isArray(updates)||updates.length!==existing.length||new Set(updates.map(u=>u.calendar_id)).size!==existing.length||updates.filter(u=>u.calendar_role==="time_block").length>1)return fail(400);
 const changes=[];
 for(const c of existing){
 const u=updates.find(item=>item.calendar_id===c.id);
 if(!u||!["time_block","real","ignore"].includes(u.calendar_role)||typeof u.sync_enabled!=="boolean")return fail(400);
 changes.push({...c,role:u.calendar_role==="time_block"?"model_week":u.calendar_role==="real"&&u.sync_enabled?"actual":"ignore"});
 }
 if(changes.length&&(await db().from("calendars").upsert(changes)).error)throw Error();
 return settings(uid);
});
