"use client";
import {useState} from "react";
const day=86400000;
function age(date?:string){
 const now=new Date().toLocaleDateString("sv-SE",{timeZone:"America/Santo_Domingo"});
 return date?(Date.parse(now)-Date.parse(date))/day:Infinity;
}
export function pattern(dates:string[]){
 const days=Array.from(new Set(dates)).sort().reverse();
 if(!days.length)return "no gifts on file";
 if(dates.length===1)return "one gift on file";
 const gaps=days.slice(1,5).map((date,i)=>(Date.parse(days[i])-Date.parse(date))/day);
 if(gaps.length>=2&&gaps.every(x=>x>=24&&x<=38))return "monthly pattern";
 if(gaps.length>=1&&gaps.every(x=>x>=330&&x<=400))return "annual pattern";
 return "repeat giving";
}
export default function Brief({kind,stage,latest,last,review=false}:{kind:string;stage:string;latest?:string;last?:string;review?:boolean}){
 const [busy,wait]=useState(false),[answer,set]=useState(""),[failed,fail]=useState("");
 const gift=!latest?"none":age(latest)<=30?"recent":age(latest)>365?"over a year ago":"this past year";
 const contact=!last?"unknown":age(last)<14?"recent":"older";
 const goal=review||contact==="recent"?"review":kind==="prospect"?
   (["personal_conversation","small_group_or_briefing"].includes(stage)?"invite":"listen"):
   gift==="recent"?"thank":gift==="over a year ago"?"reconnect":"listen";
 const fallback={review:"Check recent conversations, identity and contact preferences before any outreach.",thank:"Thank them personally. Ask what first connected them with Three Trees.",listen:"Ask what part of Three Trees they would like to hear more about.",invite:"Ask if a short update with a small group would interest them.",reconnect:"Start with a personal check-in. Leave giving history out of the conversation."}[goal];
 async function generate(){
   wait(true);fail("");
   try{
    const res=await fetch("/api/donors/brief",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind,pattern:stage,gift,contact,goal})});
    if(!res.ok){
      const code=(await res.json().catch(()=>null))?.error;
      const messages:Record<string,string>={
        "missing-token":"Vercel authentication is not configured.",
        "gateway-401":"AI Gateway rejected authentication.",
        "gateway-402":"Check AI Gateway credits and spending limits.",
        "gateway-403":"Check AI Gateway access and account verification.",
        "gateway-429":"AI request limit reached. Try again later.",
        "connection":"AI Gateway did not respond in time or could not connect.",
        "empty-response":"The model returned no text."
      };
      fail(messages[code]||([401,403].includes(res.status)?"Refresh Daybook and sign in again.":"Briefing failed ("+(/^gateway-\d{3}$/.test(code)?code:res.status)+")."));
      return;
    }
    set((await res.json()).text);
   }catch{fail("Could not reach Daybook. Check your connection.")}finally{wait(false)}
 }
 return <div style={{borderLeft:"3px solid #9ab696",padding:"6px 12px",margin:"12px 0"}}>
 <strong>{goal==="review"?"Review before outreach":"Conversation prep"}</strong>
 {!answer&&<p>{fallback}</p>}
 <div aria-live="polite">{answer?<><small>AI suggestion · check against your records</small><p style={{whiteSpace:"pre-line"}}>{answer}</p></>:<>
 {failed&&<p>{failed} The guidance above is from Daybook.</p>}
 <button disabled={busy} onClick={generate}>{busy?"Preparing…":failed?"Retry AI briefing":"Generate AI briefing"}</button>
 <small>Uses Vercel AI credits. Only categories are shared, not names, amounts or notes.</small>
 </>}</div></div>
}
