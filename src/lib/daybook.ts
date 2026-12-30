import {createClient} from "@supabase/supabase-js";
import {NextRequest,NextResponse} from "next/server";
import {google} from "googleapis";
import {createCipheriv,createDecipheriv,createHash,randomBytes} from "node:crypto";

export const owner=process.env.DAYBOOK_OWNER_EMAIL;
export const secondary=process.env.DAYBOOK_SECONDARY_EMAIL;
export function origin(){
 const e=process.env;
 const url=e.VERCEL_ENV==="preview" ? "https://"+(e.VERCEL_BRANCH_URL || e.VERCEL_URL) : e.APP_BASE_URL;
 if (!url || !/^https:\/\/[a-z0-9.-]+$/.test(url)) throw Error();
 return url;
}
export function db(){
 const url=process.env.DAYBOOK_SUPABASE_URL;
 if(url!=="https://mrmforwfybpdejbokayg.supabase.co") throw Error();
 return createClient(url,process.env.DAYBOOK_SUPABASE_SECRET_KEY!,{global:{fetch:(input,init)=>fetch(input,{...init,cache:"no-store"})},auth:{persistSession:false,autoRefreshToken:false}});
}
export const oauth=()=>new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID,process.env.GOOGLE_CLIENT_SECRET,origin()+"/api/auth/google/callback");
export const random=()=>randomBytes(32).toString("base64url");
export const hash=(v:string)=>createHash("sha256").update(v).digest("hex");
export const cookie={secure:true,httpOnly:true,sameSite:"lax" as const,path:"/"};
export const sid="__Host-daybook";
export function digest(r:NextRequest){return hash(origin()+":"+ (r.cookies.get(sid)?.value||""))}
export async function session(r:NextRequest, connection?:ReturnType<typeof db>){
 if(!r.cookies.has(sid)) return null;
 const {data,error}=await (connection??db()).from("daybook_sessions").select("user_id").eq("digest",digest(r)).gt("expires_at",new Date().toISOString()).maybeSingle();
 if(error) throw Error();
 return data?.user_id as string|undefined;
}
export const fail=(status=503)=>NextResponse.json({error:status===401?"Connect your personal Google account first.":"Daybook could not complete this request."},{status,headers:{"Cache-Control":"no-store"}});
export function guard(fn:(r:NextRequest,uid:string)=>Promise<Response>){
 return async(r:NextRequest)=>{
 try{
 if(r.method==="POST" && r.headers.get("origin")!==origin())return fail(403);
 const uid=await session(r);
 if(!uid)return fail(401);
 const res=await fn(r,uid);
 res.headers.set("Cache-Control","private, no-store");
 return res;
 }catch{return fail()}
 }
}
function key(){
 const k=Buffer.from(process.env.DAYBOOK_TOKEN_KEY||"","hex");
 if(k.length!==32)throw Error();
 return k;
}
export function seal(id:string,token:string){
 const iv=randomBytes(12);
 const c=createCipheriv("aes-256-gcm",key(),iv);
 c.setAAD(Buffer.from(id));
 const body=Buffer.concat([c.update(token,"utf8"),c.final()]);
 return Buffer.concat([iv,c.getAuthTag(),body]).toString("base64");
}
export async function accounts(uid:string){
 const {data,error}=await db().from("google_accounts").select("id,email").eq("user_id",uid).is("revoked_at",null);
 if(error||!data?.length)throw Error();
 return data as {id:string,email:string}[];
}
export async function client(id:string){
 const {data,error}=await db().rpc("daybook_read",{a:id});
 if(error||!data)throw Error();
 const buf=Buffer.from(String(data),"base64");
 const d=createDecipheriv("aes-256-gcm",key(),buf.subarray(0,12));
 d.setAAD(Buffer.from(id));d.setAuthTag(buf.subarray(12,28));
 const auth=oauth();
 auth.setCredentials({refresh_token:Buffer.concat([d.update(buf.subarray(28)),d.final()]).toString()});
 return auth;
}
