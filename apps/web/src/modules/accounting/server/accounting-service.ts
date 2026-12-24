import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import type { AccountingRow } from "../schema";

/** Every paid bill and credit note of a month ("2026-12"); the database checks report.read and the plan. */
export async function getAccountingMonth(db: SupabaseClient<Database>, branchId: string, month: string): Promise<AccountingRow[]> {
  return unwrap(await db.rpc("accounting_month", { p_branch: branchId, p_month: `${month}-01` })) as unknown as AccountingRow[];
}
