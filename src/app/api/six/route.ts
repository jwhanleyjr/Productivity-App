import {NextResponse} from "next/server";
import {guard,db} from "../../../lib/daybook";
export const dynamic="force-dynamic";
const reply=(value:unknown,status=200)=>NextResponse.json(value,{status});
export const GET=guard(async(_,uid)=>{
 const {data,error}=await db().from("daybook_sprints").select("start_day,goals,revision").eq("user_id",uid).order("start_day",{ascending:false});
 if(error)throw error;
 return reply(data);
});
export const POST=guard(async(req,uid)=>{
 const {start_day,goals,revision}=await req.json();
 const valid=(s:unknown,n:number)=>typeof s==="string"&&s.length<=n;
 if(typeof start_day!=="string"||!/^20\d\d-\d\d-\d\d$/.test(start_day)||!Number.isFinite(Date.parse(start_day))||
 new Date(start_day).toISOString().slice(0,10)!==start_day||!Number.isSafeInteger(revision)||revision<0||
 !Array.isArray(goals)||goals.length!==6||!goals.some(g=>typeof g?.title==="string"&&g.title.trim())||
 goals.some(g=>!valid(g?.title,140)||!valid(g.next,240)||typeof g.done!=="boolean"||!Array.isArray(g.weeks)||g.weeks.length!==6||g.weeks.some((x:unknown)=>!valid(x,240))||
 (!g.title.trim()&&(g.done||g.next.trim()||g.weeks.some((x:string)=>x.trim())))))return reply(null,400);
 const clean=goals.map(({title,next,done,weeks})=>({title,next,done,weeks}));
 const table=db().from("daybook_sprints");
 const write=revision?table.update({goals:clean,revision:revision+1}).eq("user_id",uid).eq("start_day",start_day).eq("revision",revision)
 :table.insert({user_id:uid,start_day,goals:clean});
 const {data,error}=await write.select("start_day,goals,revision").maybeSingle();
 if(error&&error.code!=="23505")throw error;
 return data?reply(data):reply(null,409);
});