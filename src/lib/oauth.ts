import {NextRequest,NextResponse} from "next/server";
import {db,origin,owner,secondary,oauth,random,hash,session,cookie,sid,seal,fail,digest} from "./daybook";
const flow="__Host-daybook-flow";
export async function start(r:NextRequest){
 try{
 const base=origin();
 if(r.nextUrl.origin!==base)return NextResponse.redirect(base+"/auth/connect");
 const link=r.nextUrl.searchParams.get("link")==="ministry";
 if(link && !await session(r))return fail(401);
 const email=link?secondary:owner;
 if(!email)throw Error();
 const state=random(),nonce=random(),verifier=random();
 const url=new URL(oauth().generateAuthUrl({
 access_type:"offline",prompt:"consent",login_hint:email,state,
 scope:["openid","email","https://www.googleapis.com/auth/calendar.readonly","https://www.googleapis.com/auth/tasks","https://www.googleapis.com/auth/gmail.readonly"]
 }));
 url.searchParams.set("nonce",nonce);
 url.searchParams.set("code_challenge",Buffer.from(hash(verifier),"hex").toString("base64url"));
 url.searchParams.set("code_challenge_method","S256");
 const res=NextResponse.redirect(url);
 res.cookies.set(flow,[state,nonce,verifier,link?"link":"login"].join("."),{...cookie,maxAge:600});
 res.headers.set("Cache-Control","no-store");
 return res;
 }catch{return fail()}
}
export async function callback(r:NextRequest){
 let stage="flow";
 function problem(status=503){
   console.warn("Daybook OAuth callback",stage,status);
   return NextResponse.json({error:"Google connection incomplete. Restart from the dashboard.",stage},
     {status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
 }
 try{
 const [state,nonce,codeVerifier,mode]=(r.cookies.get(flow)?.value||"").split(".");
 const p=r.nextUrl.searchParams,code=p.get("code");
 if(!code||!state||!nonce||!codeVerifier||state!==p.get("state")||r.nextUrl.origin!==origin())return problem(400);
 const link=mode==="link";
 const email=link?secondary:owner;
 stage="owner_session";
 const s=db();
 const linkedUser=link?await session(r,s):null;
 if(!email||(!linkedUser&&link))return problem(403);
 const auth=oauth();
 stage="google_exchange";
 const {tokens}=await auth.getToken({code,codeVerifier});
 if(!tokens.id_token){stage="missing_identity";return problem(403)}
 if(!tokens.refresh_token){stage="missing_refresh";return problem(403)}
 stage="verify_identity";
 const claims=(await auth.verifyIdToken({idToken:tokens.id_token,audience:process.env.GOOGLE_CLIENT_ID!})).getPayload();
 if(!claims?.email_verified){stage="unverified";return problem(403)}
 if(claims.email?.toLowerCase()!==email){stage="account_selection";return problem(403)}
 if((claims as {nonce?:string}).nonce!==nonce){stage="nonce";return problem(403)}
 stage="owner_lookup";

 // Sessions have a foreign key to the sole Daybook owner. Only personal login may bootstrap it.
 let uid=linkedUser;
 if(link){
   if(!uid)return problem(403);
 }else{
 const row=await s.from("daybook_owner").select("user_id").maybeSingle();
 if(row.error)throw Error();
 uid=row.data?.user_id;
 if(!uid){
 stage="owner_create";
 const result=await s.auth.admin.createUser({email,email_confirm:true});
 if(result.error||!result.data.user)throw Error();
 uid=result.data.user.id;
 if((await s.from("daybook_owner").insert({user_id:uid})).error)throw Error();
 }
 }
 if(!uid)return problem(403);
 stage="account_save";
 const account=await s.from("google_accounts").upsert({user_id:uid,google_sub:claims.sub,email,scopes:(tokens.scope||"").split(" "),revoked_at:null},{onConflict:"google_sub"}).select("id").single();
 if(account.error||!account.data)throw Error();
 const a=account.data.id;
 stage="credential_save";
 if((await s.rpc("daybook_store",{a,sealed:seal(a,tokens.refresh_token)})).error)throw Error();
 stage="dashboard_redirect";
 const res=NextResponse.redirect(origin()+"/dashboard");
 res.headers.set("Referrer-Policy","no-referrer");
 res.headers.set("Cache-Control","no-store");
 res.cookies.delete(flow);
 if(!link){
 stage="session_save";
 const token=random();
 const sessions=()=>s.from("daybook_sessions");
 if((await sessions().insert({digest:hash(origin()+":"+token),user_id:uid,expires_at:new Date(Date.now()+43200000).toISOString()})).error)throw Error();
 await sessions().delete().eq("digest",digest(r));
 await sessions().delete().lt("expires_at",new Date().toISOString());
 res.cookies.set(sid,token,{...cookie,maxAge:43200});
 }
 return res;
 }catch{return problem()}
}
