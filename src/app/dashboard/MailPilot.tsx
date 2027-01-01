"use client";
import {useEffect,useState,useRef} from "react";
import {categories,cooldown,previewGroup} from "../../lib/mailPilot";
type Result={category:string;summary:string;why:string;next:string;due?:string;topic:string;evidence:number;promises:{source:number;action:string;due?:string}[]};
type Row={source:string;email:string;id:string;at:string;direction:string;status:string;result:Result|null};

const url="/api/google/mail-pilot";
const label=["Immediate","Today","This week","My commitment","Waiting on others","Awareness","Resolved"];
export default function MailPilot({filter}:{filter:string}){

 type Group={email:string;rows:Row[];counts:Record<string,number>;started?:string;finished?:string};
 const [groups,set]=useState<Group[]>([]),[msg,say]=useState("Loading…"),[busy,lock]=useState(false);
 const stop=useRef(false);
 async function refresh(){
  const r=await fetch(url,{cache:"no-store"});
  if(!r.ok)throw Error();
  set(await r.json());
 }
 useEffect(()=>{refresh().then(()=>say("")).catch(()=>say("Refresh and sign in again."));return ()=>{stop.current=true}},[]);
 const visible=groups.flatMap(g=>g.rows).filter(r=>filter==="All"||r.source===filter);
 const previews=visible.filter(r=>r.result&&previewGroup(r.result)).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
 const grouped=new Set(previews);
 const key=(r:Row)=>r.email+":"+r.id;
  const link=(r:Row)=><a href={"https://mail.google.com/mail/u/?authuser="+encodeURIComponent(r.email)+"#all/"+encodeURIComponent(r.id)} target="_blank" rel="noreferrer">Open Gmail ↗</a>;
 const title=(r:Row)=>r.source+" · "+r.direction+" · "+new Date(r.at).toLocaleString("en-US",{timeZone:"America/Santo_Domingo"});

 const resume=groups.some(g=>g.started&&!g.finished);
 async function run(){
  if(busy)return;
  stop.current=false;lock(true);say("Checking Gmail…");
  const queue=groups.filter(g=>!resume||!g.finished).map(g=>({email:g.email,start:!resume||!g.started,retries:0}));
  let steps=0;
  async function wait(seconds:number,reason:string){
   const until=Date.now()+seconds*1000;
   while(!stop.current&&Date.now()<until){
    say(reason+" · continuing in "+Math.ceil((until-Date.now())/1000)+"s");
    await new Promise(r=>setTimeout(r,1000));
   }
  }
  try{
   while(queue.length&&!stop.current){
    const task=queue.shift()!;
    const res=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:task.email,start:task.start,mode:"full-inbox"})});
    const result=await res.json().catch(()=>null);
    if(!res.ok){
     const reason=result?.error||"Server "+res.status;
     if(res.status===429&&task.retries<4){
      queue.unshift(task);
      await wait(cooldown(task.retries++,result.retryAfter||0),reason);
      continue;
     }
     if(res.status>=500&&task.retries<3&&!/401|403|402|Reconnect|denied/.test(reason)){
      queue.unshift(task);
      await wait(20*2**task.retries++,reason);
      continue;
     }
     say(reason+" · Review paused.");break;
    }
    task.start=false;task.retries=0;
    set(prev=>prev.map(g=>g.email===task.email?{...g,counts:result.counts}:g));
    if(!result.finished)queue.push(task);
    say("Reviewing both accounts…");
    if(++steps%10===0)await refresh();
    if(queue.length)await wait(result.retrying?30:6,result.retrying?"Retrying a conversation":"Reviewing both accounts");
   }
   await refresh();
   if(stop.current)say("Paused. Progress saved.");
   else if(!queue.length&&steps)say(prev=>prev.includes("paused")?prev:"Scan finished. Check private and failed items separately.");
  }catch{say("Connection interrupted. Refresh and resume from saved progress.")}
  finally{lock(false)}
 }
 return <section><header><h2>AI inbox review</h2>
 {busy?<button onClick={()=>{stop.current=true}}>Pause after thread</button>:<button disabled={!groups.length} onClick={run}>{resume?"Resume review":"Review both inboxes"}</button>}</header>
 <p>All Inbox conversations plus 30 days of Sent. Keep this tab open. Filters only change the results shown.</p>
 <small>Routine preview and passing checks may be classified locally. Starting a review sends eligible subject and message excerpts to OpenAI through Vercel AI Gateway. Uses paid AI credits. Names may remain. Privacy exclusions below apply. Attachments are not analyzed. No Gmail changes.</small>
 {groups.map(g=><p key={g.email}><b>{g.email}</b> · {g.counts.reviewed||0} reviewed · {g.counts.private||0} private · {g.counts.failed||0} failed</p>)}
 <p role="status">{msg}</p>
 <small>Saved assessments · verify suggestions in Gmail. Previous results remain visible during review.</small>
 {visible.some(r=>!r.result)&&<details><summary>Private, changed or failed · {visible.filter(r=>!r.result).length}</summary>
 {visible.filter(r=>!r.result).map(r=><p key={key(r)}>{r.status} · {title(r)} {link(r)}</p>)}</details>}
 {previews.length>0&&<details><summary>Awareness · Productivity-App preview failures · {previews.length}</summary>
 <p>Check the latest deployment before acting. Older failures may have been superseded.</p>
 {previews.map(r=><p key={key(r)}>{title(r)} · {r.result!.summary} {link(r)}</p>)}</details>}
 {categories.map((category,i)=>{
  const matches=visible.filter(r=>!grouped.has(r)&&r.result?.category===category).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  if(!matches.length)return null;
  return <details key={category} open={i<2}><summary><strong>{label[i]} · {matches.length}</strong></summary>
  {matches.map(r=>{
   const x=r.result!;
   return <article className="donorRow" key={key(r)}>
   <strong>{x.summary}</strong><small>{title(r)} · Message {x.evidence}</small>
   <p>{x.why}</p><p><b>Next:</b> {x.next} {x.due&&" · Due "+x.due}</p>
   {x.promises.map((p,j)=><p key={j}><b>Possible promise · #{p.source}:</b> {p.action} {p.due}</p>)}
   <small>Proposed 6×6: {x.topic}</small>{link(r)}</article>
  })}</details>
 })}
 </section>
}