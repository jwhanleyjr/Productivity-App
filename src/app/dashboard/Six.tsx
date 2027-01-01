"use client";
import {useEffect,useState} from "react";
type Goal={title:string;next:string;done:boolean;weeks:string[]};
type Plan={start_day:string;revision:number;goals:Goal[]};
const day=86400000;
const delta=(a:string,b:string)=>(Date.parse(a)-Date.parse(b))/day;
const plus=(s:string,n:number)=>s&&Number.isFinite(Date.parse(s))?new Date(Date.parse(s)+n*day).toISOString().slice(0,10):"";
const blank=(start_day:string):Plan=>({start_day,revision:0,goals:Array.from({length:6},()=>({title:"",next:"",done:false,weeks:Array(6).fill("")}))});
function phase(p:Plan,t:string){
 const n=delta(t,p.start_day);
 return n<0?"Upcoming":n>=42?"Ended":"Week "+(1+Math.floor(n/7))+" of 6";
}
export function useSix(open:()=>void){
 const [plans,list]=useState<Plan[]>([]),[draft,set]=useState<Plan>(),[msg,say]=useState("Loading priorities…"),[busy,lock]=useState(false),[dirty,mark]=useState(false);
 const today=new Date().toLocaleDateString("sv-SE",{timeZone:"America/Santo_Domingo"});
 const current=plans.find(p=>delta(today,p.start_day)>=0&&delta(today,p.start_day)<42);
 useEffect(()=>{
  let live=true;
  fetch("/api/six",{cache:"no-store"}).then(async r=>{
   if(!r.ok)throw Error();
   const rows:Plan[]=await r.json();
   if(!live)return;
   list(rows);set(rows.find(p=>delta(today,p.start_day)>=0&&delta(today,p.start_day)<42)||rows[0]||blank(today));say("");
  }).catch(()=>{if(live)say("Could not load priorities. Refresh to retry.")});
  return ()=>{live=false};
 },[]);
 const six=<section><header><h2>John’s 6×6</h2><button onClick={open}>{current?"Review":"Plan"} ↗</button></header>
 {current?<><small>{phase(current,today)} · {current.goals.filter(g=>g.done).length}/6 complete · through {plus(current.start_day,41)}</small>
 <div className="goals">{current.goals.map((g,i)=><div key={i}><b>{g.done?"✓":i+1}</b><span style={{overflowWrap:"anywhere"}}>{g.title||"Open slot"}{!g.done&&g.next&&<small>{g.next}</small>}</span></div>)}</div></>:<p>{!draft?msg:"No active cycle. Choose six priorities for the next six weeks."}</p>}
 {dirty&&<small>Unsaved changes in 6×6</small>}</section>;
 if(!draft)return {six,editor:<section>{msg}</section>};
 const p=draft;
 function edit(i:number,patch:Partial<Goal>){
  set({...p,goals:p.goals.map((g,j)=>j===i?{...g,...patch}:g)});mark(true);say("");
 }
 function switchTo(next:Plan){
  if(dirty&&!confirm("Discard unsaved changes?"))return;
  set(next);mark(false);say("");
 }
 async function save(){
  if(!p.start_day||!p.goals.some(g=>g.title.trim()))return say("Choose a date and name at least one priority.");
  if(!p.revision&&plans.some(x=>Math.abs(delta(x.start_day,p.start_day))<42))return say("Choose a start date outside existing cycles.");
  lock(true);
  try{
   const r=await fetch("/api/six",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(p)});
   if(r.status===409)return say("A newer version exists. Copy your edits before refreshing.");
   if(r.status===400)return say("Check the start date and name every slot with progress or a next step.");
   if(!r.ok)throw Error();
   const saved:Plan=await r.json();
   list([saved,...plans.filter(x=>x.start_day!==saved.start_day)].sort((a,b)=>b.start_day.localeCompare(a.start_day)));
   set(saved);mark(false);say("Saved to Daybook.");
  }catch{say("Save could not be confirmed. Keep your edits here and check your connection.")}finally{lock(false)}
 }
 const controls=<div role="status"><button disabled={busy||!dirty} onClick={save}>{busy?"Saving…":"Save cycle"}</button> {msg||(dirty?"Unsaved changes":"")}</div>;
 const editor=<section className="sprint"><header><h2>Six priorities · six weeks</h2>{controls}</header>
 <fieldset disabled={busy}>
 <label>Cycle<select value={p.revision?p.start_day:""} onChange={e=>switchTo(plans.find(x=>x.start_day===e.target.value)||blank(plans[0]&&plus(plans[0].start_day,42)>today?plus(plans[0].start_day,42):today))}>
 <option value="">New cycle</option>{plans.map(x=><option key={x.start_day} value={x.start_day}>{x.start_day} · {phase(x,today)}</option>)}</select></label>
 <label>Start date<input type="date" disabled={!!p.revision} value={p.start_day} onChange={e=>{set({...p,start_day:e.target.value});mark(true);say("")}}/></label>
 <p>{p.start_day&&phase(p,today)} · Ends {plus(p.start_day,41)} · {p.goals.filter(g=>g.done).length}/6 complete</p>
 <progress max={6} value={p.goals.filter(g=>g.done).length} aria-label="Priorities completed"/>
 <div className="sixGrid">{p.goals.map((g,i)=><article key={i}>
 <header><strong>Priority {i+1}</strong><label><input type="checkbox" checked={g.done} disabled={!g.title.trim()&&!g.done} onChange={e=>edit(i,{done:e.target.checked})}/> Complete</label></header>
 <label>Six-week outcome<input maxLength={140} placeholder={i===0?"Example: Log every donor conversation the same day":"What will be different?"} value={g.title} onChange={e=>edit(i,{title:e.target.value})}/></label>
 <label>Next action<input maxLength={240} value={g.next} onChange={e=>edit(i,{next:e.target.value})}/></label>
 <details><summary>Weekly check-ins · {g.weeks.filter(w=>w.trim()).length}/6</summary>
 {g.weeks.map((w,j)=><label key={j}>Week {j+1} · {plus(p.start_day,j*7)}<input maxLength={240} placeholder="Milestone or progress" value={w} onChange={e=>edit(i,{weeks:g.weeks.map((v,k)=>j===k?e.target.value:v)})}/></label>)}</details>
 </article>)}</div></fieldset>{controls}</section>;
 return {six,editor};
}