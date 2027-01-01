"use client";
import {useEffect,useRef,useState} from "react";
type Row={deferred:number;privateRows:{thread_id:string;last_at:string;direction:string}[];email:string;rules:string[];count:number;restricted:number;synced?:string};
const url="/api/google/mail-sync";
async function read():Promise<Row[]>{
 const r=await fetch(url,{cache:"no-store"});
 if(!r.ok)throw Error();
 return r.json();
}
export default function MailSync(){
 const [rows,set]=useState<Row[]>([]),[status,say]=useState("Loading sync status…"),[busy,lock]=useState(false);
 const [notes,report]=useState<Record<string,string>>({});
 const stop=useRef(false);
 useEffect(()=>{
  stop.current=false;
  read().then(data=>{set(data);say("")}).catch(()=>say("Sync status unavailable. Refresh and sign in again."));
  return ()=>{stop.current=true};
 },[]);
 async function run(only?:string,exclude?:string){
  if(busy)return;
  lock(true);stop.current=false;say("");
  try{
   const active=rows.filter(r=>!only||only===r.email).map(r=>r.email);
   const counts=new Map<string,number>(),tries=new Map<string,number>();
   const delay=async(seconds:number)=>{for(let i=0;i<seconds*4&&!stop.current;i++)await new Promise(resolve=>setTimeout(resolve,250))};
   while(active.length&&!stop.current){
    const email=active.shift()!;
    const tell=(v:string)=>report(prev=>({...prev,[email]:v}));
    async function retry(reason:string,rate=false){
     const n=tries.get(email)||0;
     if(only||n>=4){tell(reason+" · Paused. Resume from the saved batch.");return}
     const seconds=(rate?15:5)*Math.pow(2,n);
     tries.set(email,n+1);
     tell(reason+" · Retrying in "+seconds+"s ("+(n+1)+"/4)");
     await delay(seconds);active.push(email);
    }
    try{
     const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,action:only?"rules":"sync",exclude})});
     if(!r.ok){
      const info=await r.json().catch(()=>null);
      if(info?.retry??(r.status>=500||r.status===429))await retry(info?.error||"Server "+r.status,info?.rate||r.status===429);
      else tell(r.status===409?"Another sync updated this account. Refresh before retrying.":r.status===401?"Sign in again.":info?.error||"Request failed: "+r.status);
      continue;
     }
     const result=await r.json();tries.delete(email);
     const n=(counts.get(email)||0)+(result.processed||0);counts.set(email,n);
     if(!result.finished)active.push(email);
     tell(only?"Exclusions saved. Sync to recheck privacy.":result.finished?(result.deferred?"Scan ended with "+result.deferred+" pending. Sync again to retry.":"Up to date"):"Checked "+n+" this run");
     if(!only){await read().then(set).catch(()=>{});await delay(2)}
    }catch{await retry("Connection interrupted")}
   }
   if(stop.current)say("Paused. Resume from the last saved batch.");
   set(await read());
  }catch{say("Refresh to check the last saved batch.")}finally{lock(false)}
 }
 return <section><header><h2>Mailbox sync</h2>
 {busy?<button onClick={()=>{stop.current=true}}>Pause after batch</button>:<button disabled={!rows.length} onClick={()=>run()}>Sync both accounts</button>}</header>
 <p>First run: 30 days of Inbox and Sent. Then only changes. Keep Inbox open while syncing. The reply suggestions below still use the earlier quick scan.</p>
 <small>No AI. Message text is checked in memory only. Restricted threads are flagged for private review, not automatically assessed.</small>
 <div role="status">{status}</div>
 {rows.map(r=><article className="donorRow" key={r.email}>
 <strong>{r.email}</strong><p>{r.count} indexed · {r.restricted} restricted</p>
 <small>Last completed: {r.synced?new Date(r.synced).toLocaleString("en-US",{timeZone:"America/Santo_Domingo"}):"Not yet synced"}</small>
 <span role="status">{notes[r.email]}</span>
 {r.deferred>0&&<p>{r.deferred} unavailable · queued for retry</p>}
 {!!r.restricted&&<details><summary>Review restricted threads ({r.restricted})</summary>
 <p>Daybook privacy flag, not a Gmail setting. A sender or keyword matched, or message text could not be read. No Gmail labels were changed.</p>
 {r.restricted>100&&<small>Newest 100 shown</small>}
 <div style={{maxHeight:240,overflow:"auto"}}>{r.privateRows.map(t=><a key={t.thread_id} style={{display:"block",padding:"6px"}} target="_blank" rel="noreferrer" href={"https://mail.google.com/mail/u/?authuser="+encodeURIComponent(r.email)+"#all/"+encodeURIComponent(t.thread_id)}>{new Date(t.last_at).toLocaleString("en-US",{timeZone:"America/Santo_Domingo"})} · {t.direction} · Open in Gmail ↗</a>)}</div></details>}
 <details><summary>Privacy exclusions</summary>
 <p>One email, domain, subject keyword or exact Gmail thread ID per line. Matches skip body retrieval in this sync. Saving restarts the 30-day scan.</p>
 <form onSubmit={e=>{e.preventDefault();run(r.email,String(new FormData(e.currentTarget).get("rules")||""))}}>
 <textarea name="rules" aria-label={"Exclusions for "+r.email} defaultValue={r.rules.join("\n")} disabled={busy} maxLength={3000} rows={4} style={{width:"100%"}}/>
 <button disabled={busy}>Save exclusions</button></form></details></article>)}
 </section>
}