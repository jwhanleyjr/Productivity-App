"use client";
import {useEffect,useState} from "react";

type Call={id:string;name:string;done:boolean;reason:string;others:string[];phone?:string;email?:string;hold?:string;
 contact?:string;partial:boolean;gifts:{gift_date:string;amount:number}[]|null};
const money=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
function tel(phone:string){
 const n=phone.replace(/\D/g,"");
 return "tel:"+(n.length===10?"+1":phone.startsWith("+")||n.length===11&&n.startsWith("1")?"+":"")+n;
}
export default function Calls({version,open}:{version:number;open?:()=>void}){
 const [data,set]=useState<{week:string;calls:Call[]}>();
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
 <p>Last recorded household contact<br/>{c.contact||(c.partial?"Unavailable":"No contact on file")}{c.partial&&c.contact?" (partial)":""}</p>
 <strong>Recent household gifts</strong>
 {!c.gifts?<p>Gift history unavailable</p>:!c.gifts.length?<p>No gifts on file</p>:c.gifts.map((g,i)=><div className="gift" key={i}><span>{g.gift_date.slice(0,10)}</span><span>{money.format(g.amount)}</span></div>)}
 </details>
 {!c.done&&(c.hold?<strong>{c.hold}</strong>:c.phone?<a href={tel(c.phone)}>{c.phone}</a>:<small>No phone on file</small>)}
 </div>)}</>}
 </>}
 </section>;
}