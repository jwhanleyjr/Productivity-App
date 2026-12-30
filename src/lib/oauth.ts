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
 res.cookies.set(flow+state,[state,nonce,verifier,link?"link":"login"].join("."),{...cookie,maxAge:600});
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
 const p=r.nextUrl.searchParams,code=p.get("code");
 const returned=p.get("state")||"";
 if(r.nextUrl.origin!==origin()){stage="wrong_origin";return problem(400)}
 if(!/^[a-zA-Z0-9_-]{43}$/.test(returned)){stage="missing_state";return problem(400)}
 const [state,nonce,codeVerifier,mode]=(r.cookies.get(flow+returned)?.value||"").split(".");
 if(!state||!nonce||!codeVerifier||state!==returned||!["link","login"].includes(mode)){
   stage="expired_or_missing_attempt";return problem(400);
 }
 if(p.has("error")||!code){stage="google_consent_incomplete";return problem(400)}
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
 // Both Google identities were enrolled during setup. Never create an owner on reconnect.
 stage="enrolled_account";
 const account=await s.from("google_accounts").select("id,user_id")
   .eq("google_sub",claims.sub).eq("email",email).is("revoked_at",null).single();
 if(account.error||!account.data)return problem(403);
 const {id:a,user_id:uid}=account.data;
 if(!uid||(link&&linkedUser!==uid))return problem(403);
 const scopes=(tokens.scope||"").split(" ");
 if(!["tasks","calendar.readonly","gmail.readonly"].every(scope=>scopes.includes("https://www.googleapis.com/auth/"+scope))){
   stage="missing_permissions";return problem(403);
 }
 stage="credential_save";
 if((await s.rpc("daybook_store",{a,sealed:seal(a,tokens.refresh_token)})).error)throw Error();
 stage="update_scopes";
 if((await s.from("google_accounts").update({scopes}).eq("id",a).eq("user_id",uid)).error)throw Error();
 stage="dashboard_redirect";
 const res=NextResponse.redirect(origin()+"/dashboard");
 res.headers.set("Referrer-Policy","no-referrer");
 res.headers.set("Cache-Control","no-store");
 res.cookies.set(flow+state,'',{...cookie,maxAge:0});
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
