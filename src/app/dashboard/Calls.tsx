"use client";
import {useEffect,useState} from "react";

import Recruitment from "./Recruitment";
import {Directory,DonorProfile} from "./Directory";
type Call={account:string;latest?:{request_id:string;sync?:string;recorded_at:string;outcome:string;note:string};id:string;name:string;done:boolean;reason:string;others:string[];phone?:string;email?:string;hold?:string;
 contact?:string;partial:boolean;gifts:{gift_date:string;amount:number}[]|null};
const money=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
function tel(phone:string){
 const n=phone.replace(/\D/g,"");
 return "tel:"+(n.length===10?"+1":phone.startsWith("+")||n.length===11&&n.startsWith("1")?"+":"")+n;
}
type Pair={target:string;source:string;destination:string;verified:boolean};
type PickRow={pairs?:Pair[]|null;id:string;name:string;flags:string[];date:string;amount:number;previous?:string;last?:string;
 hold?:"identity"|"recent"|"channel";phone?:string;email?:string;decision?:string;resume?:string};
const labels:Record<string,string>={first_gift:"First gift",first_gift_review:"Verify first gift",annual_thanks:"Annual gift",
 significant:"Significant gift",giving_milestone:"Giving milestone",at_risk:"Giving gap",welcome_back:"Welcome back",anniversary:"Anniversary"};
const badges=(row?:PickRow)=>row?.flags.map(f=><span className="reasonChip" key={f}>{labels[f]||f}</span>);
function useRelationships(version:number,retry:number){
 const [list,setList]=useState<{day:string;items:PickRow[]}|null>();
 useEffect(()=>{
   const ctrl=new AbortController();
   fetch("/api/donors/relationships",{signal:ctrl.signal,cache:"no-store"}).then(async r=>{
     if(!r.ok)throw Error();
     const result=await r.json();
     if(!ctrl.signal.aborted)setList(result);
   }).catch(()=>{if(!ctrl.signal.aborted)setList(null)});
   return ()=>ctrl.abort();
 },[version,retry]);
 return list;
}
function group(p:PickRow){
 if(p.decision)return "Set aside";
 if(p.hold==="identity")return "Review possible duplicates";
 if(p.hold||(!p.phone&&!p.email))return "Check before contacting";
 return p.flags.includes("at_risk")||p.flags.includes("welcome_back")?"Reconnect":"Thank someone";
}
export default function Calls({version,open}:{version:number;open?:()=>void}){
 const [profile,show]=useState("");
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
 const list=useRelationships(version,retry);
 const [saving,save]=useState("");
 const scheduled=new Set(data?.calls.map(c=>c.id));
 const rows=(list?.items||[]).filter(p=>!scheduled.has(p.id));
 const groups=["Thank someone","Reconnect","Review possible duplicates","Check before contacting","Set aside"];
 const top=rows.filter(p=>groups.slice(0,2).includes(group(p))).slice(0,3);
 async function decide(p:PickRow,decision:string){
   if(saving||!list)return;
   if(decision==="contacted"&&!window.confirm("Set aside "+p.name+" for 30 days? This only hides the suggestion. It does not log a call or change preferences."))return;
   save(p.id);
   try{
     const r=await fetch("/api/donors/relationships",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:p.id,decision,day:list.day})});
     if(!r.ok)throw Error();
     say(p.name+(decision==="undo"?" restored.":" set aside. Undo in Donors → Set aside."));
     again(n=>n+1);
   }catch{say("Could not confirm the change. Refresh and check Set aside.");}
   finally{save("")}
 }
 async function confirmPair(p:PickRow,pair:Pair,kind:string){
   if(!list||saving||!pair.verified||!kind)return;
   if(!window.confirm([pair.source,pair.destination,"","Confirm separate donor records: "+kind+"?","This stops duplicate warnings for this pair only. Gifts and accounts stay separate."].join("\n")))return;
   save(p.id);
   try{
     const res=await fetch("/api/donors/relationships",{method:"POST",headers:{"Content-Type":"application/json"},
       body:JSON.stringify({...pair,kind,id:p.id,day:list.day,decision:"distinct"})});
     say(res.ok?"Relationship saved. Other matches still need review.":res.status===409?"This match changed. Review the refreshed list.":"Could not save this relationship.");
   }catch{say("Save not confirmed. Check the refreshed list.");}
   finally{save("");again(n=>n+1)}
 }
 const suggestions=!list?(list===null?<p>Suggestions unavailable. <button onClick={()=>again(n=>n+1)}>Retry</button></p>:<p>Loading suggestions…</p>):<>
 <small>Daily suggestions · {list.day} · separate from weekly calls</small>
 {groups.map((title,i)=>{
   const all=rows.filter(p=>group(p)===title);
   const visible=open?top.filter(p=>group(p)===title):all;
   if(!all.length)return null;
   return <details className="relGroup" key={title} open={i<2&&visible.length>0}>
    <summary>{title} <span>{all.length}</span></summary>
    {visible.map(p=><div className="donorRow" key={p.id}>
     <button className="dirName" onClick={()=>show(p.id)}>{p.name}</button><div>{badges(p)}</div>
     <p>{money.format(p.amount)} · {p.date}</p>
     {p.previous&&<small>Previous gift · {p.previous}</small>}
     <small>{p.last?"Last recorded activity · "+p.last:"No activity on file · check before contacting"}</small>
     {p.decision?<p>{p.decision==="contacted"?"Already contacted":"Deferred"} · back {p.resume} if still eligible</p>:
      p.hold==="identity"?<>
       <p>Check shared contact details before outreach. No records merged.</p>
       {p.pairs?.map(pair=><details key={pair.target}>
        <summary>Compare with {pair.destination}</summary>
        <p>{pair.source}<br/>{pair.destination}</p>
        {pair.verified?<form onSubmit={e=>{
          e.preventDefault();
          void confirmPair(p,pair,String(new FormData(e.currentTarget).get("kind")||""));
        }}>
         <label>Relationship<br/><select style={{maxWidth:"100%",padding:"8px"}} name="kind" required defaultValue="">
          <option value="" disabled>Choose relationship</option>
          <option>Family</option><option>Organization contact</option><option>Other shared contact</option>
         </select></label>
         <p>Keep these accounts and gifts separate. Only this pair’s warning will be dismissed.</p>
         <div className="relActions"><button type="submit" disabled={!!saving}>Not a Duplicate — Known Relationship</button></div>
        </form>:<small>Check in Bloomerang first. Both records must be verified.</small>}
       </details>)}
      </>:
      p.hold==="recent"?<p>Check recent activity before another contact.</p>:
      group(p)==="Check before contacting"?<p>Verify preferred contact method.</p>:
      <div>{p.phone&&<a href={tel(p.phone)}>{p.phone}</a>} {p.email&&<a href={"mailto:"+encodeURIComponent(p.email).replace("%40","@")}>{p.email}</a>}</div>}
     <div className="relActions">{(p.decision?[["undo","Undo"]]:[["contacted","Already contacted"],["later","Remind in 3 days"],["skip","Skip this week"]]).map(([key,label])=>
      <button disabled={!!saving} key={key} onClick={()=>decide(p,key)}>{label}</button>)}</div>
    </div>)}
    {open&&all.length>visible.length&&<button onClick={open}>See all {all.length} in Donors ↗</button>}
   </details>;
 })}
 {!rows.length&&<p>No additional suggestions today.</p>}
 </>;
 const total=data?.calls.length||0,done=data?.calls.filter(c=>c.done).length||0;
 return <section className="calls">
 {profile&&<DonorProfile id={profile} review={!list||!data||list.items.some(p=>p.id===profile&&!!(p.hold||p.decision))||data.calls.some(c=>c.id===profile&&!!(c.hold||c.done))} close={()=>show("")}/>}
 {!open&&<Directory show={show}/>}
 {!open&&<Recruitment/>} 
 <header><h2>Donor relationships</h2>{open&&<button onClick={open}>Donors ↗</button>}</header>
 {message&&<p role="status">{message}</p>}
 {failed?<p>Could not load calls. <button onClick={()=>again(n=>n+1)}>Retry</button></p>:!data?<p>Loading calls…</p>:<>
 <small>Scheduled calls · Week of {data.week}</small>
 {!total?<p>No calls assigned this week.</p>:<>
 <p><strong>{done} of {total} complete</strong> · {total-done} remaining</p>
 <progress aria-label="Weekly calls completed" max={total} value={done}/>
 <details className="relGroup" open><summary>Scheduled calls <span>{total-done} open</span></summary>{data.calls.map(c=><div className="donorRow" key={c.id}>
 <div>{badges(list?.items.find(p=>p.id===c.id))}</div><details>
 <summary>{c.done?"✓ ":""}{c.name}{c.done?" · Completed":""}</summary>
 <button className="dirName" onClick={()=>show(c.id)}>View household & history ↗</button>
 <small>{c.reason}</small>
 {c.others.length>0&&<p>Also in household: {c.others.join(", ")}</p>}
 {c.email&&<a href={"mailto:"+encodeURIComponent(c.email).replace("%40","@")}>{c.email}</a>}
 <p>Last external household contact<br/>{c.contact||(c.partial?"Unavailable":"No contact on file")}{c.partial&&c.contact?" (partial)":""}</p>
 <strong>Recent household gifts</strong>
 {!c.gifts?<p>Gift history unavailable</p>:!c.gifts.length?<p>No gifts on file</p>:c.gifts.map((g,i)=><div className="gift" key={i}><span>{g.gift_date.slice(0,10)}</span><span>{money.format(g.amount)}</span></div>)}
 </details>
 {!c.done&&(c.hold?<strong>{c.hold}</strong>:c.phone?<a href={tel(c.phone)}>{c.phone}</a>:<small>No phone on file</small>)}
 {c.latest&&<p>Daybook · {new Date(c.latest.recorded_at).toLocaleDateString("en-US",{timeZone:"America/Santo_Domingo"})} · {c.latest.outcome}{c.latest.note&&<small>{c.latest.note}</small>}</p>}
 {c.latest&&<Approval key={c.latest.request_id} call={c} refresh={()=>again(n=>n+1)}/>}
 {!c.done&&!c.hold&&<RecordCall key={data.week+c.account} call={c} week={data.week} saved={s=>{say(s);again(n=>n+1)}}/>}
 </div>)}</details></>}
 {suggestions}
 {open&&<Recruitment open={open}/>}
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
 <small>Saves in Daybook. Approve separately to send to Bloomerang.</small>
 {error&&<span role="alert">{error}</span>}
 <div><button type="submit" disabled={busy||!outcome}>{busy?"Saving…":completes?"Save & complete call":"Save attempt"}</button>
 <button type="button" disabled={busy} onClick={()=>start("")}>Cancel</button></div>
 </form>;
}

function Approval({call,refresh}:{call:Call;refresh:()=>void}){
 const [busy,wait]=useState(false);
 const [error,report]=useState("");
 const item=call.latest!;
 const states:Record<string,string>={approved:"Approved · queued for midnight",sending:"Sending or awaiting verification · do not resend",complete:"Recorded in Bloomerang",review:"Held for identity review",cancelled:"Cancelled · Daybook only"};
 const cancel=item.sync==="approved";
 async function change(){
   if(busy||!window.confirm(cancel?"Cancel this queued export?":
     "Send this outbound phone acknowledgement to Bloomerang? Verify the surviving account after any merge.\n"+call.name+" · ID "+call.account+"\n"+item.outcome+"\n"+item.note))return;
   wait(true);
   try{
     const r=await fetch("/api/donors/weekly",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:cancel?"cancel":"approve",request:item.request_id,account:call.account})});
     if(!r.ok)throw Error();
     report("");refresh();
   }catch{report("Not confirmed. Refresh before trying again.")}
   finally{wait(false)}
 }
 return <div><small>{item.sync?states[item.sync]:"Daybook only"}</small>
 {(cancel||(!item.sync&&!call.hold))&&<button disabled={busy} onClick={change}>{cancel?"Cancel export":"Approve for Bloomerang"}</button>}
 {error&&<small role="alert">{error}</small>}</div>;
}
