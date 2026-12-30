type Message={
 internalDate?:string|null; labelIds?:string[]|null; snippet?:string|null;
 payload?:{headers?:{name?:string|null;value?:string|null}[]}|null
};
export function reply(messages:Message[],addresses:string[]){
 const latest=messages.filter(m=>!m.labelIds?.some(x=>["DRAFT","TRASH","SPAM"].includes(x)))
 .sort((a,b)=>Number(b.internalDate)-Number(a.internalDate))[0];
 if(!latest?.labelIds?.includes("INBOX")||latest.labelIds.includes("SENT"))return;
 const header=(key:string)=>latest.payload?.headers?.find(h=>h.name?.toLowerCase()===key)?.value||"";
 const from=header("from"),subject=header("subject")||"(no subject)";
 const address=(from.match(/<([^<>]+)>/)?.[1]||from).trim().toLowerCase();
 if(!from||addresses.includes(address)||/no[-_.]?reply|mailer-daemon|do[-_.]?not[-_.]?reply/i.test(address)||
 header("list-unsubscribe")||/^(bulk|list|junk)$/i.test(header("precedence"))||
 (header("auto-submitted") && header("auto-submitted")!=="no"))return;
 const body=subject+" "+(latest.snippet||"").split(/On .+ wrote:|El .+ escribió:/i)[0];
 const urgent=/\b(urgent|urgente|asap|immediately|de inmediato)\b/i.test(body);
 const soon=/\b(deadline|by tomorrow|today|tomorrow|by (mon|tues|wednes|thurs|fri)day|hoy|mañana|vence|plazo|antes de)\b/i.test(body);
 if(!urgent&&!soon&&!/[?¿]|\b(please|can you|could you|would you|let me know|follow.up|confirm|approve|action required|request|por favor|favor de|solicito|agradecería|confirmar|pendiente|respuesta|pou ou|tanpri|merci de)\b/i.test(body))return;
 return {subject,from,when:Number(latest.internalDate),priority:urgent?0:soon?1:2};
}
export function localDay(now=new Date()){
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Santo_Domingo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 return ["year","month","day"].map(k=>parts.find(p=>p.type===k)!.value).join("-");
}
export async function pages<T>(read:(pageToken?:string)=>Promise<{items?:T[]|null;nextPageToken?:string|null}>){
 const result:T[]=[];
 let token:string|undefined;
 do{
 const page=await read(token);
 result.push(...(page.items||[]));
 token=page.nextPageToken||undefined;
 }while(token);
 return result;
}
