import {NextResponse} from "next/server";
import {google} from "googleapis";
import {db,accounts,client,owner,guard,fail} from "./daybook";

export const overview=guard(async(_,uid)=>{
 const list=await accounts(uid);
 const clients=await Promise.all(list.map(async a=>({email:a.email,auth:await client(a.id)})));
 const main=clients.find(a=>a.email===owner);
 if(!main)return fail(401);
 const events=(await Promise.all(clients.map(async ({auth,email})=>{
 const result=await google.calendar({version:"v3",auth}).events.list({calendarId:"primary",timeMin:new Date().toISOString(),singleEvents:true,orderBy:"startTime",maxResults:10});
 return (result.data.items||[]).map(e=>({id:email+e.id,summary:e.summary,start:e.start?.dateTime||e.start?.date,end:e.end?.dateTime||e.end?.date}));
 }))).flat().sort((a,b)=>String(a.start).localeCompare(String(b.start)));
 const api=google.tasks({version:"v1",auth:main.auth});
 const lists=(await api.tasklists.list({maxResults:100})).data.items||[];
 const current=lists.find(l=>l.title==="My Tasks")||lists[0];
 const items=current?.id?(await api.tasks.list({tasklist:current.id,showCompleted:false,maxResults:100})).data.items||[]:[];
 return NextResponse.json({ok:true,events,accounts:list.map(a=>a.email),tasklist:current?{id:current.id,title:current.title}:null,tasks:items.map(({id,title,due,status})=>({id,title,due,status}))});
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
 const seen=new Set((await rows(uid)).map(c=>c.google_id));
 for(const a of await accounts(uid)){
 const api=google.calendar({version:"v3",auth:await client(a.id)});
 let pageToken:string|undefined;
 do{
 const page:import("googleapis").calendar_v3.Schema$CalendarList=(await api.calendarList.list({pageToken,maxResults:250})).data;
 for(const c of page.items||[]){
 if(!c.id||seen.has(c.id))continue;
 const role=c.id===process.env.TIMEBLOCK_CALENDAR_ID||c.summary==="Time Blocking"?"model_week":c.primary?"actual":"ignore";
 const result=await db().from("calendars").upsert({user_id:uid,account_id:a.id,google_id:c.id,name:c.summary||c.id,role,access_role:c.accessRole},{onConflict:"account_id,google_id",ignoreDuplicates:true});
 if(result.error)throw Error();
 seen.add(c.id);
 }
 pageToken=page.nextPageToken||undefined;
 }while(pageToken);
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
