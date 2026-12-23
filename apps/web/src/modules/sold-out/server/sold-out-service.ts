import "server-only";
import type { Database } from "@rm/db";
import type { StockState } from "@rm/restaurant";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";

/** The database checks that the user works at the branch, and changes nothing but availability. */
export async function setItemSoldOut(db: SupabaseClient<Database>, branchId: string, menuItemId: string, state: StockState) {
  unwrap(await db.rpc("set_item_sold_out", { p_branch: branchId, p_item: menuItemId, p_state: state }));
  return { state };
}
