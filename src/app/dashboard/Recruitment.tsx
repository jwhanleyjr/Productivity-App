"use client";
import {useState,useEffect} from "react";
import Brief from "./Brief";
const stages:Record<string,string>={contact:"Contact",engaged:"Engaged",personal_conversation:"Personal conversation",small_group_or_briefing:"Small group or briefing",considering_involvement:"Considering involvement"};
type Prospect={id:string;full_name:string;household_name?:string;relationship_source?:string;introduced_by?:string;momentum_stage:string;next_action?:string;next_action_date?:string;last_contact_date?:string;last_contact_channel?:string;facebook_profile_url?:string;messenger_available:boolean;phone?:string;email?:string;whatsapp?:string;updated_at:string;review:boolean;picked:boolean};
type List={day:string;rows:Prospect[]};
async function request(body:object,signal?:AbortSignal){
 const res=await fetch("/api/donors/recruitment",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store",signal});
 if(!res.ok&&![400,409].includes(res.status))throw Error();
 return res.json();
}
function Editor({p,day,finish}:{p?:Prospect;day:string;finish:(data?:List)=>void}){
 const [busy,set]=useState(false),[error,warn]=useState("");
 const field=(title:string,name:string,value?:string,type="text",required=false)=><label>{title}
 <input name={name} type={type} required={required} defaultValue={value||""} max={name==="last"?day:undefined} maxLength={500}/></label>;
 return <form className="recruitEdit" onSubmit={async e=>{
 e.preventDefault();if(busy)return;
 const fd=new FormData(e.currentTarget);
 const body:Record<string,string|boolean>={};
 fd.forEach((v,k)=>body[k]=String(v).trim());
 body.messenger=fd.has("messenger");
 if(p){body.id=p.id;body.version=p.updated_at}
 set(true);warn("");
 try{const result=await request(body);if(result.error)warn(result.error);else finish(result)}
 catch{warn("Save not confirmed. Refresh before retrying.")}finally{set(false)}
 }}>
 {field("Name *","name",p?.full_name,"text",true)}
 {field("Household","household",p?.household_name)}
 {field("How you know them *","source",p?.relationship_source,"text",true)}
 <label>Stage<select name="stage" defaultValue={p?.momentum_stage||"contact"}>{Object.entries(stages).map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></label>
 {field("Facebook or Messenger URL","facebook",p?.facebook_profile_url,"url")}
 <label><input type="checkbox" name="messenger" defaultChecked={p?.messenger_available}/> Messenger available</label>
 {field("Email","email",p?.email,"email")}{field("Phone","phone",p?.phone,"tel")}{field("WhatsApp","whatsapp",p?.whatsapp,"tel")}
 {field("Last contact","last",p?.last_contact_date,"date")}{field("Last channel","channel",p?.last_contact_channel)}
 {field("Next step *","step",p?.next_action,"text",true)}{field("Follow up on","due",p?.next_action_date,"date")}
 <div className="relActions"><button disabled={busy}>{busy?"Saving…":"Save prospect"}</button><button type="button" disabled={busy} onClick={()=>finish()}>Cancel</button></div>
 {error&&<p role="alert">{error}</p>}
 </form>
}
export default function Recruitment({open}:{open?:()=>void}){
 const [list,update]=useState<List|null>(),[edit,choose]=useState<Prospect|null>(),[retry,reload]=useState(0),[msg,say]=useState("");
 useEffect(()=>{
 const ctrl=new AbortController();
 request({},ctrl.signal).then(r=>{if(!ctrl.signal.aborted)update(r)}).catch(()=>{if(!ctrl.signal.aborted)update(null)});
 return ()=>ctrl.abort();
 },[retry]);
 if(!list)return <p>{list===null?<button onClick={()=>reload(n=>n+1)}>Retry recruitment</button>:"Loading prospects…"}</p>;
 const day=list.day;
 const picks=list.rows.filter(p=>p.picked);
 const due=list.rows.filter(p=>!p.review&&p.next_action_date&&p.next_action_date<=list.day);
 function card(p:Prospect){
 const url=p.facebook_profile_url;
 return <div key={p.id} className="donorRow">
 <strong>{p.full_name}</strong> <span className="reasonChip">{stages[p.momentum_stage]}</span>
 <small>{[p.household_name,p.relationship_source,p.introduced_by&&"Via "+p.introduced_by].filter(Boolean).join(" · ")}</small>
 {p.review?<p>Check donor directory before outreach · possible donor, assignment or restriction.</p>:<>
 <p>{p.next_action||"Ask how they first connected with Three Trees."}</p>
 <div>{url&&/^https:\/\/(?:[\w-]+\.)*(facebook\.com|messenger\.com|m\.me|fb\.com)\//i.test(url)?<a href={url} target="_blank" rel="noopener noreferrer">{p.messenger_available?"Messenger / Facebook":"Facebook profile"} ↗ </a>:p.messenger_available?"Messenger · ":""}
 {[p.email,p.phone,p.whatsapp&&"WhatsApp "+p.whatsapp].filter(Boolean).join(" · ")}</div></>}
 <small>Last contact: {p.last_contact_date||"Not recorded"} {p.last_contact_channel}</small>
 {p.next_action_date&&<small>{p.next_action_date<day?"Overdue":p.next_action_date===day?"Due today":"Follow up"} · {p.next_action_date}</small>}
 {!open&&!p.review&&<Brief key={p.updated_at} kind="prospect" stage={p.momentum_stage} last={p.last_contact_date} review={!!p.next_action_date&&p.next_action_date>day}/>}
 {!open&&<button onClick={()=>{choose(p);say("")}}>Update stage & follow-up</button>}
 </div>
 }
 return <div className="directory recruitment">
 <header><h2>Donor recruitment</h2>{open?<button onClick={open}>Pipeline ↗</button>:<button onClick={()=>{choose(null);say("")}}>+ Add prospect</button>}</header>
 <small>{list.day} · {due.length} follow-ups due · {list.rows.length} in pipeline</small>
 {msg&&<p role="status">{msg}</p>}
 {edit!==undefined?<Editor key={edit?.id||"new"} p={edit||undefined} day={list.day} finish={r=>{if(r){update(r);say("Saved in Daybook. No message sent.")}choose(undefined)}}/>:<>
 {picks.length?<><h3>Today’s connections</h3>{picks.map(card)}</>:<p>{list.rows.length?"No eligible suggestions today.":"No active prospects yet. Add someone you know in Donors."}</p>}
 {!open&&list.rows.some(p=>!p.picked)&&<details className="relGroup"><summary>Other prospects · {list.rows.length-picks.length}</summary>{list.rows.filter(p=>!p.picked).map(card)}</details>}
 </>}
 </div>
}
