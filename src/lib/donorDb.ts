import "server-only";
import {createClient} from "@supabase/supabase-js";

// Keep the donor key bound to its project, independent of Daybook's auth DB.
const donorUrl = "https://zxhgyyopiobhljaodjnx.supabase.co";

export function donorDb() {
  const key = process.env.DONOR_SUPABASE_SECRET_KEY?.trim();
  if (!key) return null;
  if (!key.startsWith("sb_secret_")) throw new Error("Invalid donor key type");
  return createClient(donorUrl, key, {
    auth: {persistSession:false, autoRefreshToken:false, detectSessionInUrl:false},
    global: {fetch:(input, init)=>fetch(input, {...init, cache:"no-store", redirect:"error"})}
  });
}
