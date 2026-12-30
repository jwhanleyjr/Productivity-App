"use client";
import {useState,useEffect,useRef} from "react";
import "./daybook.css";
type Feed={
 day:string;sources:{name:string,email:string}[];warnings:string[];
 events:{start:string,end:string,title:string,model:boolean,allowed:boolean,sources:string[]}[];
 mail:{url:string,priority:number,from:string,subject:string,source:string}[];
 tasks:{id:string,title:string,hasChildren:boolean,parent:string,list:string,due:string,source:string}[];
};
function time(v:string){
 return new Date(v).toLocaleTimeString("en-US",{timeZone:"America/Santo_Domingo",hour:"numeric",minute:"2-digit"});
}

const zone="America/Santo_Domingo";
const goals=["Close year-end accounts","Thank 30 donor families","Submit CONANI reports","Host a leadership briefing","Fund Grove windows","Publish Moodle Unit 3"];
const tabs=["Today","Tasks","Inbox","6×6","Donors","Nutrition"];
const upcoming:Record<string,string>={
 "Donors":"Weekly calls, giving history, prospects and household details will appear here.",
 "Nutrition":"Meal logging, Daily Dozen progress, weekly weigh-ins and BMI will appear here.",
 "6×6":"Six priorities for six weeks. Editing, milestones and progress tracking are coming later."
};
function Pines(){
 return <svg aria-hidden="true" viewBox="0 0 560 165" className="art" preserveAspectRatio="none">
 <defs><path id="pine" d="M0 0L-8 23 -4 21 -14 37 -7 34 -19 52 -11 49 -24 70 -3 65 -3 78 3 78 3 65 24 70 11 49 19 52 7 34 14 37 4 21 8 23Z"/></defs>
 <path fill="#38705a" d="M0 165L135 118 174 114 256 76 281 82 340 61 395 37 414 43 459 25 560 76V165Z"/>
 <path fill="#639076" d="M0 165L141 134 252 104 322 112 412 68 560 103V165Z"/>
 <path fill="#2c5947" d="M0 165Q160 113 290 131T560 93V165Z"/>
 {Array.from({length:39},(_,i)=><use key={i} href="#pine" fill="#204e3c" transform={`translate(${105+12*i} ${142-i*1.2-(i*17)%25}) scale(${.23+i*.009})`}/>)}
 <path fill="#92ae88" d="M30 165Q260 119 344 142T560 108V165Z"/>
 {[.63,1,.7,1.5,.93].map((v,i)=><use key={i} href="#pine" fill="#10392d" transform={`translate(${413+36*i} ${165-v*72}) scale(${v})`}/>)}
 </svg>
}
function Pending(){return <span className="pending">Pending feature</span>}
function Goals(){return <div className="goals">{goals.map((g,i)=><div key={g}><b>{i+1}</b>{g}</div>)}</div>}
function range(e:Feed["events"][number]){
 return e.start.length===10?"All day":time(e.start)+" – "+time(e.end);
}
export default function Dashboard(){
 const [feed,set]=useState<Feed>();
 const [error,report]=useState("");
 const [filter,choose]=useState("All");
 const [tab,go]=useState("Today");
 const [pins,pin]=useState<string[]>([]);
 const [clock,tick]=useState(0);
 const [version,reload]=useState(0);
 const [saving,setSaving]=useState("");
 const [donorStatus,setDonorStatus]=useState("");
 async function checkDonors(){
   setDonorStatus("Checking…");
   try {
     const response=await fetch("/api/donors/status",{cache:"no-store"});
     if(response.status===401){setDonorStatus("Sign in again to check the connection.");return;}
     const result=await response.json();
     setDonorStatus(response.ok && result.status==="connected" ? "Connected · weekly call queue readable" :
       result.status==="pending" ? "Pending · donor key not configured" : "Unable to verify donor access.");
   } catch {setDonorStatus("Connection check failed. Try again.");}
 }
 const [notice,notify]=useState("");
 const revision=useRef(0);
 const lock=useRef(false);
 async function complete(t:Feed["tasks"][number]){
   if(lock.current||t.hasChildren||!window.confirm("Mark this task complete in Google Tasks?\n\n"+t.title+"\n"+t.source+" · "+t.list))return;
   lock.current=true;
   setSaving(t.id);
   notify("");
   try{
     const res=await fetch("/api/tasks/complete",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:t.id})});
     const result=await res.json();
     if(!res.ok||result.completed!==true||result.id!==t.id)throw Error();
     revision.current++;
     set(old=>old?{...old,tasks:old.tasks.filter(x=>x.id!==t.id)}:old);
     pin(ids=>ids.filter(id=>id!==t.id));
     notify("Completed in "+t.source+" · "+t.list+": "+t.title);
   }catch{
     notify("Could not confirm completion. Refresh to check Google Tasks before retrying.");
   }finally{
     lock.current=false;setSaving("");
   }
 }
 function control(t:Feed["tasks"][number]){
   return <button className="doneTask" disabled={!!saving||t.hasChildren}
     aria-label={t.hasChildren?"Finish subtasks first":"Complete "+t.title}
     onClick={()=>complete(t)}>{saving===t.id?"Saving…":t.hasChildren?"Subtasks first":"✓ Done"}</button>
 }
 const [busy,loading]=useState(true);
 useEffect(()=>{
 tick(Date.now());
 const timer=setInterval(()=>tick(Date.now()),15000);
 const refresh=setInterval(()=>{if(!document.hidden)reload(n=>n+1)},300000);
 const wake=()=>{if(!document.hidden){tick(Date.now());reload(n=>n+1)}};
 document.addEventListener("visibilitychange",wake);
 return ()=>{clearInterval(timer);clearInterval(refresh);document.removeEventListener("visibilitychange",wake)};
 },[]);
 useEffect(()=>{
 const controller=new AbortController();
 const started=revision.current;
 loading(true);
 fetch("/api/google/data",{cache:"no-store",signal:controller.signal}).then(async res=>{
 if(res.status===401){set(undefined);pin([]);report("Sign in with your personal Google account to see your day.");return}
 if(!res.ok)throw Error();
 const body:Feed=await res.json();
 if(started!==revision.current||controller.signal.aborted)return;
 set(body);report("");
 }).catch(()=>{if(!controller.signal.aborted)report("Could not refresh. Any visible items are from the last sync.")})
 .finally(()=>{if(!controller.signal.aborted)loading(false)});
 return ()=>controller.abort();
 },[version]);
 const now=new Date(clock);
 const hour=Number(now.toLocaleString("en-US",{hour:"2-digit",hourCycle:"h23",timeZone:zone}));
 const visible=(source:string)=>filter==="All"||source===filter;
 const mailLimits=feed?.warnings.filter(w=>w.endsWith(": showing newest 40 eligible threads"))||[];
 const events=feed?.events||[];
 const tasks=feed?.tasks.filter(t=>visible(t.source))||[];
 const mail=feed?.mail.filter(m=>visible(m.source))||[];
 const timed=events.filter(e=>e.start.length>10);
 const active=timed.filter(e=>Date.parse(e.start)<=clock&&Date.parse(e.end)>clock);
 const current=active.find(e=>!e.model)||active[0];
 const next=timed.find(e=>Date.parse(e.start)>clock);
 const stop=current?Math.min(Date.parse(current.end),...timed.filter(e=>!e.model&&Date.parse(e.start)>clock&&current.model).map(e=>Date.parse(e.start))):next?Date.parse(next.start):0;
 const minutes=Math.ceil((stop-clock)/60000);
 const picks=pins.map(id=>feed?.tasks.find(t=>t.id===id));
 const today=tab==="Today";
 function visit(name:string){if(name==='Today')choose('All');go(name);window.scrollTo(0,0)}

 const replies=<section><header><h2>Needs a reply</h2><button onClick={()=>visit("Inbox")}>{mail.length} suggestions {today?"↗":""}</button></header>
 {!today&&<small>Suggested from subject and snippet · up to 40 threads per inbox over 14 days</small>}
 {mail.slice(0,today?4:undefined).map(m=><a key={m.url} href={m.url} className="entry" target="_blank" rel="noreferrer">
 <b className="face">{m.from.replace(/^["']?/,"").charAt(0).toUpperCase()}</b>
 <span className="grow"><strong>{m.from.split("<")[0]||m.from}</strong><small>{m.source} · {m.subject}</small></span>
 <span className={"tag p"+m.priority}>{["Urgent","Time-sensitive","Routine"][m.priority]}</span>↗</a>)}
 {!mail.length&&<p>No suggestions loaded.</p>}</section>;
 const priorities=<section><header><h2>Today’s big three</h2><button onClick={()=>visit("Tasks")}>Choose tasks ↗</button></header>
 <small>Pins last until reload. Done updates Google Tasks.</small>
 {[0,1,2].map(i=><div className="entry taskrow" key={i}><b className="num">{i+1}</b>
 {pins[i]?<>{picks[i]&&control(picks[i]!)}<span className="grow">{picks[i]?.title||"Task no longer available"}<small>{picks[i]?.source}</small></span><button onClick={()=>pin(pins.filter((_,j)=>i!==j))}>Unpin</button></>:<button onClick={()=>visit("Tasks")}>+ Pin an open task</button>}</div>)}</section>;
 const six=<section><header><h2>John’s 6×6</h2><Pending/></header>
 <small>Example priorities · not an active six-week cycle</small><Goals/></section>;
 return <div className="book">
 <div className="bar"><header><button className="brand" onClick={()=>visit("Today")}><svg width="44" height="33" viewBox="0 0 50 38" aria-hidden="true">{[10,25,40].map(x=><path key={x} transform={"translate("+x+" "+(x===25?0:8)+") scale("+(x===25?1:.75)+")"} fill="currentColor" d="M0 0L-7 14H-4L-10 22H-6L-12 30H-2V36H2V30H12L6 22H10L4 14H7Z"/>)}</svg>Daybook</button>
 <nav>{tabs.map(t=><button key={t} aria-pressed={t===tab} onClick={()=>visit(t)}>{t}</button>)}</nav>
 <button disabled={busy} onClick={()=>reload(n=>n+1)}>{busy?"Syncing…":"↻ Refresh"}</button>
 <button className="face" aria-label="Account settings" onClick={()=>visit("Settings")}>JH</button></header></div>
 <main><header className="intro"><h1>{today?clock?"Good "+(hour<12?"morning":hour<18?"afternoon":"evening")+", John":"Today":tab}</h1>
 {clock>0&&<div>{now.toLocaleDateString("en-US",{timeZone:zone,weekday:"long",month:"short",day:"numeric"})} · {time(now.toISOString())}</div>}</header>
 {error&&<aside>{error} <a href="/api/auth/google/start">Sign in</a></aside>}
 {notice&&<aside role="status" className="result">{notice}<button onClick={()=>notify("")}>Dismiss</button></aside>}
 {feed?.warnings.filter(w=>!mailLimits.includes(w)).map((w,i)=><aside key={i}>{w} · <button onClick={()=>visit("Settings")}>Connections</button></aside>)}
 {tab==="Settings"?<section><h2>Connections</h2>{feed?.sources.map(s=><p key={s.email}>{s.name} · {s.email}</p>)}
 <p><a href="/api/auth/google/start">Connect personal Google</a></p><p><a href="/api/auth/google/start?link=ministry">Link ministry Google</a></p>
 <p><a href="/settings/calendars">Calendar settings ↗</a></p><h2>Donor Engagement</h2>
 <p><button type="button" disabled={donorStatus==="Checking…"} onClick={checkDonors}>Test donor connection</button></p>
 <p role="status">{donorStatus}</p>
 <form method="post" action="/api/auth/session"><button>Sign out</button></form></section>
 :upcoming[tab]?<><section><header><h2>{tab==="6×6"?"Six-week planning":tab==="Nutrition"?"Meal & health journal":"Donor engagement"}</h2><Pending/></header><p>{upcoming[tab]}</p>
 {tab==="Nutrition"&&<div className="goals">{["Meals & recipes","Daily Dozen","21 Tweaks","Weekly weight & BMI"].map(x=><div key={x}>{x} · —</div>)}</div>}</section>{tab==="6×6"&&six}</>
 :!feed?busy?<p>Checking both accounts…</p>:null:
 <>
 {!today&&<nav>{["All","Personal","Ministry"].map(x=><button key={x} aria-pressed={filter===x} onClick={()=>choose(x)}>{x}</button>)}</nav>}
 {today?<div className="columns"><div>
 <section className="focus"><Pines/><div className="grow">
 <div className="label">{current?current.model?"Now · Model Week":"Now · Commitment":next?"Up next":"Today"}</div>
 <h2>{current?.title||next?.title||"No more timed events"}</h2>
 <p>{current?range(current)+(current.allowed?" · Tasks allowed":current.model?" · Protected":""):next?range(next):"Review your open tasks or inbox."}</p>
 {active.filter(e=>!e.model).length>1&&<p>Overlapping commitments · check timeline</p>}
 <button onClick={()=>visit("Tasks")}>{feed.tasks.length} open tasks ↗</button>
 <button onClick={()=>visit("Inbox")}>{feed.mail.length} possible replies</button></div>
 {minutes>0&&<div className="ring" style={{background:"conic-gradient(#ffddb9 "+(current?100*(stop-clock)/(stop-Date.parse(current.start)):100)+"%,#ffffff33 0)"}}><div><strong>{minutes} min</strong>{current?"remaining":"until start"}</div></div>}</section>
 {priorities}{six}{replies}</div>
 <div><section><header><h2>Time Blocking</h2><a href="/settings/calendars">Settings ↗</a></header>
 {!events.length&&<p>No events loaded.</p>}
 {events.map((e,i)=><div key={i} className={"slot "+(active.includes(e)?"live":e.end.length>10&&Date.parse(e.end)<=clock?"past":"")}>
 <span>{e.start.length===10?"All day":time(e.start)}</span>
 <div className={e.model?"model":"fixed"}>{e.title}<small>{e.sources.join(" + ")} · {e.allowed?"Tasks allowed":e.model?"Protected":"Commitment"}</small></div></div>)}</section>
 <section className="calls"><header><h2>Donors to call this week</h2><Pending/></header>
 <p>Weekly assignments and call progress will appear here once Donor Engagement is connected.</p>
 <button onClick={()=>visit("Donors")}>Preview donors ↗</button></section>
 <section className="sage"><header><h2>Nutrition</h2><Pending/></header>
 <p>Daily Dozen · Meal log · Weekly weight & BMI</p><button onClick={()=>visit("Nutrition")}>Preview nutrition ↗</button></section>
 </div></div>:tab==="Inbox"?replies:<>{priorities}<section><h2>Open tasks · {tasks.length}</h2>
 {tasks.map(t=><div className="entry taskrow" key={t.id}>{control(t)}<span className="grow">{t.parent&&<small>{t.parent} ›</small>}{t.title}<small>{t.source} · {t.list} · {t.due?t.due<feed.day?"Overdue "+t.due:t.due===feed.day?"Today":t.due:"Undated"}</small></span>
 <button disabled={pins.length>=3||pins.includes(t.id)} onClick={()=>pin([...pins,t.id])}>{pins.includes(t.id)?"Pinned":"+ Pin"}</button></div>)}</section></>}
 </>}
 {(today||tab==="Inbox")&&mailLimits.length>0&&<footer><small>
 Email review: newest 40 eligible threads per listed account · {mailLimits.map(w=>w.split(":")[0]).join(" & ")}
 </small></footer>}
 </main></div>
}
