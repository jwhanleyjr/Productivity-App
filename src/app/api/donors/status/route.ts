import {NextResponse} from "next/server";
import {guard} from "../../../../lib/daybook";
import {donorDb} from "../../../../lib/donorDb";

export const dynamic = "force-dynamic";

export const GET = guard(async () => {
  const donor = donorDb();
  if (!donor) return NextResponse.json({status:"pending"});
  // Check access without downloading any donor rows or writing test data.
  const {error} = await donor.from("weekly_call_queue")
    .select("account_id,week_start,status,completed_at", {head:true}).limit(1);
  if (error) return NextResponse.json({status:"unavailable"}, {status:503});
  return NextResponse.json({status:"connected"});
});
