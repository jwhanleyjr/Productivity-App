"use client";
import {useEffect,useState} from "react";

type Call={account:string;latest?:{recorded_at:string;outcome:string;note:string};id:string;name:string;done:boolean;reason:string;others:string[];phone?:string;email?:string;hold?:string;
 contact?:string;partial:boolean;gifts:{gift_date:string;amount:number}[]|null};
const money=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
function tel(phone:string){
 const n=phone.replace(/\D/g,"");
 return "tel:"+(n.length===10?"+1":phone.startsWith("+")||n.length===11&&n.startsWith("1")?"+":"")+n;
}
export default function Calls({version,open}:{version:number;open?:()=>void}){
 const [data,set]=useState<{week:string;calls:Call[]}>();
 const [message,say]=useState("");
 const [failed,fail]=useState(false);
 const [retry,again]=useState(0);
 useEffect(()=>{
   const ctrl=new AbortController();
   fail(false);
   fetch("/api/donors/weekly",{cache:"no-store",signal:ctrl.signal}).then(async r=>{
     if(!r.ok)throw Error();
     const result=await r.json();
     if(!ctrl.signal.aborted)set(result);
   }).catch(()=>{if(!ctrl.signal.aborted){set(undefined);fail(true)}});
   return ()=>ctrl.abort();
 },[version,retry]);
 const total=data?.calls.length||0,done=data?.calls.filter(c=>c.done).length||0;
 return <section className="calls">
 <header><h2>Donors to call this week</h2>{open&&<button onClick={open}>Donors ↗</button>}</header>
 {message&&<p role="status">{message}</p>}
 {failed?<p>Could not load calls. <button onClick={()=>again(n=>n+1)}>Retry</button></p>:!data?<p>Loading calls…</p>:<>
 <small>Week of {data.week}</small>
 {!total?<p>No calls assigned this week.</p>:<>
 <p><strong>{done} of {total} complete</strong> · {total-done} remaining</p>
 <progress aria-label="Weekly calls completed" max={total} value={done}/>
 {data.calls.map(c=><div className="donorRow" key={c.id}>
 <details open={!open}>
 <summary>{c.done?"✓ ":""}{c.name}{c.done?" · Completed":""}</summary>
 <small>{c.reason}</small>
 {c.others.length>0&&<p>Also in household: {c.others.join(", ")}</p>}
 {c.email&&<a href={"mailto:"+encodeURIComponent(c.email).replace("%40","@")}>{c.email}</a>}
 <p>Last external household contact<br/>{c.contact||(c.partial?"Unavailable":"No contact on file")}{c.partial&&c.contact?" (partial)":""}</p>
 <strong>Recent household gifts</strong>
 {!c.gifts?<p>Gift history unavailable</p>:!c.gifts.length?<p>No gifts on file</p>:c.gifts.map((g,i)=><div className="gift" key={i}><span>{g.gift_date.slice(0,10)}</span><span>{money.format(g.amount)}</span></div>)}
 </details>
 {!c.done&&(c.hold?<strong>{c.hold}</strong>:c.phone?<a href={tel(c.phone)}>{c.phone}</a>:<small>No phone on file</small>)}
 {c.latest&&<p>Daybook · {new Date(c.latest.recorded_at).toLocaleDateString("en-US",{timeZone:"America/Santo_Domingo"})} · {c.latest.outcome}{c.latest.note&&<small>{c.latest.note}</small>}</p>}
 {!c.done&&!c.hold&&<RecordCall key={data.week+c.account} call={c} week={data.week} saved={s=>{say(s);again(n=>n+1)}}/>}
 </div>)}</>}
 </>}
 </section>;
}
function RecordCall({call,week,saved}:{call:Call;week:string;saved:(s:string)=>void}){
 const [key,start]=useState("");
 const [outcome,choose]=useState("");
 const [note,write]=useState("");
 const [busy,wait]=useState(false);
 const [error,report]=useState("");
 const completes=outcome==="Spoke with donor";
 if(!key)return <button onClick={()=>{start(crypto.randomUUID());choose("");write("");report("")}}>Record interaction</button>;
 return <form style={{display:"grid",gap:10,marginTop:12}} onSubmit={async e=>{
   e.preventDefault();
   if(busy||!outcome||!window.confirm(outcome+" · "+call.name+"\n"+(completes?"Complete this weekly assignment?":"Save attempt and keep this assignment open?")))return;
   wait(true);
   try{
     const r=await fetch("/api/donors/weekly",{method:"POST",headers:{"Content-Type":"application/json"},
       body:JSON.stringify({account:call.account,week,key,outcome,note})});
     if(!r.ok||!(await r.json()).ok){
       report(r.status===409?"Assignment changed or duplicate attempt. Refresh to check.":"Save not confirmed. Check the log before retrying.");return;
     }
     start("");
     saved(call.name+": "+outcome+" saved in Daybook. "+(completes?"Assignment completed.":"Assignment still open."));
   }catch{report("Save not confirmed. Check the log before retrying.")}
   finally{wait(false)}
 }}>
 <strong>Phone call today · {call.name}</strong>
 <select required aria-label="Call outcome" disabled={busy} value={outcome} onChange={e=>choose(e.target.value)}>
 <option value="">Choose outcome</option>
 <option>Spoke with donor</option><option>Left voicemail</option><option>No answer</option>
 </select>
 <textarea disabled={busy} style={{width:"100%",boxSizing:"border-box"}} rows={3} aria-label="Call notes" maxLength={2000} placeholder="Notes (optional)" value={note} onChange={e=>write(e.target.value)}/>
 <small>Daybook only. No Bloomerang sync or preference changes.</small>
 {error&&<span role="alert">{error}</span>}
 <div><button type="submit" disabled={busy||!outcome}>{busy?"Saving…":completes?"Save & complete call":"Save attempt"}</button>
 <button type="button" disabled={busy} onClick={()=>start("")}>Cancel</button></div>
 </form>;
}
