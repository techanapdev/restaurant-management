import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import type { PlatformFinance } from "../schema";

/** Platform admins only; the database checks. */
export async function platformFinance(db: SupabaseClient<Database>): Promise<PlatformFinance> {
  return unwrap(await db.rpc("platform_finance")) as unknown as PlatformFinance;
}
