"use client";
import {useEffect,useRef,useState} from "react";
import Brief,{pattern} from "./Brief";
type Row={id:string;label:string;numbers:string};
type Profile={members:{name:string;number:number;type:string;head:boolean;phone?:string;email?:string;blocked:boolean;preferred?:string;status:string}[];
 total:number;ytd:number;count:number;gifts:{dt:string;amount:number;full_name:string}[];notes?:{dt:string;body:string;full_name:string;future:boolean}[];events:{dt:string;title:string;note?:string}[]};
const cash=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
function useDirectory<T>(body:string){
 const [state,set]=useState<{key:string;value:T|null}>();
 const [retry,bump]=useState(0);
 useEffect(()=>{
  const ctrl=new AbortController();
  const timer=setTimeout(async()=>{
   try{
    const res=await fetch("/api/donors/directory",{method:"POST",body,headers:{"Content-Type":"application/json"},cache:"no-store",signal:ctrl.signal});
    if(!res.ok)throw Error();
    const value=await res.json();
    if(!ctrl.signal.aborted)set({key:body,value});
   }catch{if(!ctrl.signal.aborted)set({key:body,value:null});}
  },220);
  return ()=>{clearTimeout(timer);ctrl.abort()};
 },[body,retry]);
 const data=state?.key===body?state.value:undefined;
 return {data,status:<p role="status">{data===null?<>Directory unavailable. <button onClick={()=>{set(undefined);bump(x=>x+1)}}>Retry</button></>:"Loading…"}</p>};
}
function Pages({page,next,change}:{page:number;next:boolean;change:(n:number)=>void}){
 return page||next?<div className="dirPages"><button disabled={!page} onClick={()=>change(page-1)}>← Previous</button>
 <small>Page {page+1}</small><button disabled={!next} onClick={()=>change(page+1)}>Next →</button></div>:null;
}
export function Directory({show}:{show:(id:string)=>void}){
 const [term,search]=useState(""),[page,change]=useState(0);
 const {data,status}=useDirectory<{rows:Row[]}>(JSON.stringify({term,page}));
 return <div className="directory">
 <header><h2>Donor directory</h2><a href="https://bloomerang-call-campaigns.vercel.app" target="_blank" rel="noopener noreferrer">Full donor dashboard ↗</a></header>
 <input type="search" autoComplete="off" aria-label="Search donors" placeholder="Name, email, phone or account number" maxLength={100} value={term} onChange={e=>{search(e.target.value);change(0)}}/>
 {term.trim()&&(!data?status:!data.rows.length?<p>No matches. Try a surname or account number.</p>:<>
 {data.rows.slice(0,20).map(r=><button className="dirResult" key={r.id} onClick={()=>show(r.id)}>{r.label}<small>#{r.numbers} →</small></button>)}
 <Pages page={page} next={data.rows.length>20} change={change}/></>)}
 {!term.trim()&&<details><summary>Browse all accounts</summary>{!data?status:<>
 {data.rows.slice(0,20).map(r=><button className="dirResult" key={r.id} onClick={()=>show(r.id)}>{r.label}<small>#{r.numbers} →</small></button>)}
 <Pages page={page} next={data.rows.length>20} change={change}/></>}</details>}
 </div>;
}
export function DonorProfile({id,close,review}:{id:string;review?:boolean;close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 const [page,change]=useState(0),[activity,tab]=useState(false),[notes,showNotes]=useState(false);
 const {data:p,status}=useDirectory<Profile>(JSON.stringify({household:id,page}));
 useEffect(()=>{const el=ref.current!;el.showModal();return ()=>el.close()},[]);
 return <dialog ref={ref} className="dirProfile" aria-label="Donor profile" onCancel={close}>
 <header><strong>Donor profile</strong><button onClick={close}>Close ×</button></header>
 {!p?status:<>
 {p.members.map((m,i)=><div className="donorRow" key={i}>
 <h2>{m.name}</h2><small>#{m.number} · {m.head?"Head of household":m.type} · {m.status}</small>
 {m.preferred&&<p>Preferred: {m.preferred}</p>}
 {m.blocked?<strong>Calls restricted or unverified</strong>:m.phone&&<a href={"tel:"+m.phone.replace(/[^+0-9]/g,"")}>{m.phone}</a>}
 {m.email&&<div>{m.email}</div>}</div>)}
 <div className="dirStats"><div><small>Lifetime</small>{cash.format(p.total)}</div><div><small>This year</small>{cash.format(p.ytd)}</div><div><small>Gifts</small>{p.count}</div></div>
 {page===0&&<>
 <p><strong>{pattern(p.gifts.map(g=>g.dt))}</strong>{p.gifts[0]&&<> · Latest {cash.format(p.gifts[0].amount)} on {p.gifts[0].dt}</>}</p>
 <small>{p.events[0]?"Last recorded: "+p.events[0].dt+" · "+p.events[0].title:"No activity on file. Check for unlogged conversations."}</small>
 <Brief key={id} records={[
 ...(p.notes||[]).filter(n=>!n.future).map(n=>"Note · "+n.dt+" · "+n.body.slice(0,900)),
 ...p.events.map(e=>"Interaction · "+e.dt+" · "+(e.title+" "+(e.note||"")).slice(0,900))
 ]} kind={p.members.some(m=>m.type==="Organization")?"organization":p.members.length>1?"household":"individual"}
 stage={pattern(p.gifts.map(g=>g.dt))} latest={p.gifts[0]?.dt} last={p.events[0]?.dt}
 review={review||p.members.some(m=>m.blocked||!!m.preferred)}/>
 </>}
 <button aria-pressed={!notes&&!activity} onClick={()=>{showNotes(false);tab(false);change(0)}}>Giving</button>
 <button aria-pressed={!notes&&activity} onClick={()=>{showNotes(false);tab(true);change(0)}}>Interactions</button>
 <button aria-pressed={notes} onClick={()=>{showNotes(true);change(0)}}>Notes</button>
 {notes?<div><AddNote key={id} household={id} members={p.members}/>
 <small>Bloomerang · Background only. Not counted as contact. Only selected excerpts are shared with AI.</small>
 {!p.notes?<p>Notes unavailable.</p>:p.notes.length?p.notes.slice(0,20).map((n,i)=><article className="donorRow" key={i}>
 <strong>{n.full_name}</strong><small>{n.dt}{n.future?" · Future date in Bloomerang — verify":""}</small>
 <p style={{whiteSpace:"pre-wrap"}}>{n.body}</p></article>):<p>No standalone notes on file.</p>}
 </div>:activity?p.events.length?p.events.slice(0,20).map((e,i)=><div className="donorRow" key={i}><small>{e.dt}</small><strong>{e.title}</strong><p>{e.note}</p></div>):<p>No interactions on file. Contact may have occurred elsewhere.</p>:
 p.gifts.length?p.gifts.slice(0,20).map((g,i)=><div className="dirResult" key={i}><span>{g.dt}<small>{g.full_name}</small></span><strong>{cash.format(g.amount)}</strong></div>):<p>No qualifying gifts on file.</p>}
 <Pages page={page} next={(notes?(p.notes||[]):activity?p.events:p.gifts).length>20} change={change}/>
 </>}
 </dialog>;
}

function AddNote({household,members}:{household:string;members:Profile["members"]}){
 const [open,toggle]=useState(false),[num,pick]=useState(""),[body,edit]=useState(""),[busy,lock]=useState(false),[msg,say]=useState("");
 const options=members.filter(m=>m.status==="Active"&&m.number);
 async function save(){
  if(busy||!num||!body.trim())return;
  lock(true);say("");
  try{
   const res=await fetch("/api/donors/notes",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({household,num,body})});
   if(res.status===409){say("Duplicate note or unavailable account. Check the selected record.");return}
   if(!res.ok||!(await res.json()).queued)throw Error();
   say("Queued for Bloomerang. Approved notes send daily at 5:15 AM. Daybook refreshes at 5:45 AM (Santo Domingo).");
   edit("");pick("");toggle(false);
  }catch{say("Could not confirm. Check Bloomerang before trying again.")}
  finally{lock(false)}
 }
 return <div className="donorRow">
 {!open?<button disabled={!options.length} onClick={()=>{toggle(true);say("")}}>+ Add note</button>:<>
 <label>Save to <select disabled={busy} value={num} onChange={e=>pick(e.target.value)}>
 <option value="">Choose a record</option>{options.map(m=><option key={m.number} value={m.number}>{m.name} #{m.number}</option>)}</select></label>
 <textarea aria-label="Standalone note" style={{width:"100%"}} rows={5} maxLength={2000} disabled={busy} value={body} onChange={e=>edit(e.target.value)} placeholder="Relationship background or personal context"/>
 <button disabled={busy||!num||!body.trim()} onClick={save}>{busy?"Queuing…":"Approve & send to Bloomerang"}</button>
 <button disabled={busy} onClick={()=>{toggle(false);edit("");pick("");say("")}}>Cancel</button></>}
 <small role="status">{msg}</small></div>
}
