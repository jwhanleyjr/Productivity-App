import {NextResponse} from "next/server";
import {db,digest,guard,sid,origin} from "../../../../lib/daybook";
export const POST=guard(async r=>{
 if((await db().from("daybook_sessions").delete().eq("digest",digest(r))).error)throw Error();
 const res=NextResponse.redirect(origin(),303);
 res.cookies.delete(sid);
 return res;
});