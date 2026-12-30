"use client";
import {useState,useEffect} from "react";
type Feed={
 day:string;sources:{name:string,email:string}[];warnings:string[];
 events:{start:string,end:string,title:string,model:boolean,allowed:boolean,sources:string[]}[];
 mail:{url:string,priority:number,from:string,subject:string,source:string}[];
 tasks:{id:string,title:string,parent:string,list:string,due:string,source:string}[];
};
function time(v:string){
 return new Date(v).toLocaleTimeString("en-US",{timeZone:"America/Santo_Domingo",hour:"numeric",minute:"2-digit"});
}
export default function Dashboard(){
 const [feed,set]=useState<Feed>();
 const [error,report]=useState("");
 const [filter,choose]=useState("All");
 useEffect(()=>{
 const controller=new AbortController();
 fetch("/api/google/data",{cache:"no-store",signal:controller.signal}).then(async res=>{
 const body=await res.json();
 if(!res.ok)throw Error(body.error||"Unable to load Daybook");
 set(body);
 }).catch(e=>{if(!controller.signal.aborted)report(e.message)});
 return ()=>controller.abort();
 },[]);
 const visible=(source:string)=>filter==="All"||source===filter;
 const events=feed?.events.filter(e=>e.sources.some(visible))||[];
 const tasks=feed?.tasks.filter(t=>visible(t.source))||[];
 const mail=feed?.mail.filter(m=>visible(m.source))||[];
 return <main style={{maxWidth:1080,margin:"auto",padding:22,color:"#18352a",fontFamily:"system-ui"}}>
 <style>{`
 main a{color:#18563c} main nav,main header{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
 main button{padding:8px 14px;border:1px solid #b8c8bc;border-radius:8px;background:white;cursor:pointer}
 main button[aria-pressed=true]{background:#123f2b;color:white}
 main section{border:1px solid #d4dfd6;border-radius:14px;padding:18px;margin:18px 0}
 main h1,main h2{font-family:Georgia,serif;margin:8px 0}
 main article{border-top:1px solid #dde6df;padding:12px 0;overflow-wrap:anywhere}
 main small{display:block;color:#516758;margin:4px 0}
 main aside{background:#fff3dd;padding:12px;margin:10px 0}
 `}</style>
 <header><h1 style={{marginRight:"auto"}}>Daybook · Today</h1>
 <a href="/settings/calendars">Calendars</a><a href="/dashboard">Refresh</a>
 <form method="post" action="/api/auth/session"><button>Sign out</button></form></header>
 <nav><a href="/api/auth/google/start">Connect personal Google</a>
 <a href="/api/auth/google/start?link=ministry">Link ministry Google</a></nav>
 {error?<aside>{error}</aside>:!feed?<p>Checking calendars, tasks and replies…</p>:<>
 <p>{feed.day} · Santo Domingo</p>
 <nav>{["All","Personal","Ministry"].map(x=><button key={x} aria-pressed={filter===x} onClick={()=>choose(x)}>{x}</button>)}</nav>
 <small>{feed.sources.map(s=>s.name+": "+s.email).join(" · ")}</small>
 {feed.warnings.map((w,i)=><aside key={i}>{w}</aside>)}
 <section><h2>Today’s timeline</h2>
 {events.map((e,i)=><article key={i}><b>{e.start.length===10?"All day":time(e.start)+" – "+time(e.end)}</b> · {e.title}
 <small>{e.sources.join(" + ")} · {e.model?e.allowed?"Model Week · Tasks allowed":"Model Week · Protected":"Commitment"}</small></article>)}
 {!events.length&&"No events loaded."}</section>
 <section><h2>Possible replies · {mail.length}</h2><small>Last 14 days · up to 40 threads per inbox · suggested from subject and snippet</small>
 {mail.map(m=><article key={m.url}><small>{m.source} · {["Urgent","Time-sensitive","Routine"][m.priority]}</small>
 <a href={m.url} target="_blank" rel="noreferrer">{m.subject}</a> · {m.from}</article>)}
 {!mail.length&&"No suggestions loaded."}</section>
 <section><h2>Open tasks · {tasks.length}</h2>
 {tasks.map(t=><article key={t.id}><small>{t.source} · {t.list} · {t.due? t.due<feed.day?"Overdue "+t.due:t.due===feed.day?"Today":t.due:"Undated"}</small>
 {t.parent&&<span>{t.parent} › </span>}{t.title}</article>)}
 {!tasks.length&&"No tasks loaded."}</section></>}
 </main>
}
