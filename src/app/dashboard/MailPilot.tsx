"use client";
import {useEffect,useState} from "react";
import {categories} from "../../lib/mailPilot";
type Result={category:string;summary:string;why:string;next:string;due?:string;topic:string;evidence:number;promises:{source:number;action:string;due?:string}[]};
type Row={source:string;email:string;id:string;at:string;direction:string;stale:boolean;result:Result|null};
type Preview={fingerprint:string;input:{today:string;messages:{by:string;number:number;subject:string;text:string;day:string}[]}};
const url="/api/google/mail-pilot";
const label=["Immediate","Today","This week","My commitment","Waiting on others","Awareness","Resolved"];
export default function MailPilot({filter}:{filter:string}){
 const [rows,set]=useState<Row[]>([]),[count,total]=useState(0),[preview,show]=useState<Preview>(),[busy,lock]=useState(false),[msg,say]=useState("Loading…"),[selected,pick]=useState("");
 async function refresh(){
  const r=await fetch(url,{cache:"no-store"});
  if(!r.ok)throw Error();
  const x=await r.json();set(x.rows);total(x.count);
 }
 useEffect(()=>{refresh().then(()=>say("")).catch(()=>say("Could not load pilot. Refresh to retry."))},[]);
 const visible=rows.filter(r=>filter==="All"||r.source===filter);
 const options=visible.filter(r=>!r.result&&!r.stale);
 const key=(r:Row)=>r.email+":"+r.id;
 const current=options.find(r=>key(r)===selected);
 const link=(r:Row)=><a href={"https://mail.google.com/mail/u/?authuser="+encodeURIComponent(r.email)+"#all/"+encodeURIComponent(r.id)} target="_blank" rel="noreferrer">Open Gmail ↗</a>;
 const title=(r:Row)=>r.source+" · "+r.direction+" · "+new Date(r.at).toLocaleString("en-US",{timeZone:"America/Santo_Domingo"});
 async function run(r:Row,approve?:string){
  lock(true);say("");
  try{
   const res=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:r.email,id:r.id,approve})});
   const result=await res.json();
   if(!res.ok){show(undefined);say(result.error||"Unable to load thread.");return}
   if(!approve){show(result);return}
   show(undefined);pick("");await refresh();say("Assessment saved. Check the suggestion against Gmail.");
  }catch{say("Could not confirm. Refresh before retrying.")}finally{lock(false)}
 }
 return <section><header><h2>AI inbox review</h2><strong>Pilot · {count}/20</strong></header>
 <p>Only approved conversations are assessed. Unreviewed mail may still be urgent.</p>
 {visible.filter(r=>r.result).sort((a,b)=>categories.indexOf(a.result!.category)-categories.indexOf(b.result!.category)).map(r=>{
 const x=r.result!;
 return <article className="donorRow" key={key(r)}>
 <strong>{label[categories.indexOf(x.category)]} · {x.summary}</strong>
 <small>{title(r)} · Evidence: message {x.evidence}</small>
 <p>{x.why}</p><p><b>Next:</b> {x.next} {x.due&&" · Due "+x.due}</p>
 {x.promises.map((p,i)=><p key={i}><b>Possible promise · #{p.source}:</b> {p.action} {p.due}</p>)}
 <small>Proposed 6×6 alignment: {x.topic}</small>{link(r)}</article>})}
 {visible.filter(r=>r.stale).map(r=><p key={key(r)}>Changed since review · {title(r)} {link(r)}</p>)}
 {count<20&&<><label>Recent eligible conversations
 <select style={{display:"block",width:"100%",padding:10,margin:"10px 0"}} disabled={busy} value={current?selected:""} onChange={e=>{pick(e.target.value);show(undefined);say("")}}>
 <option value="">Select a thread…</option>{options.map(r=><option key={key(r)} value={key(r)}>{title(r)}</option>)}</select></label>
 {current&&<>{link(current)} {!preview?<button disabled={busy} onClick={()=>run(current)}>Preview only</button>:<>
 <p>Review the exact excerpts below. Names and private details may remain. Attachments and some quoted text are omitted.</p>
 <div style={{maxHeight:310,overflow:"auto",overflowWrap:"anywhere"}}>{preview.input.messages.map(m=><article className="donorRow" key={m.number}><strong>#{m.number} · {m.by} · {m.day}</strong><p>{m.subject}</p><p>{m.text}</p></article>)}</div>
 <p>Approval sends these excerpts and today’s date via Vercel AI Gateway to the model for review. Daybook saves the assessment and suggested commitments, not the message text. Uses AI credits.</p>
 <button disabled={busy} onClick={()=>run(current,preview.fingerprint)}>Approve & analyze one thread</button> <button disabled={busy} onClick={()=>show(undefined)}>Cancel</button></>}</>}</>}
 <p role="status">{busy?"Working…":msg}</p></section>
}