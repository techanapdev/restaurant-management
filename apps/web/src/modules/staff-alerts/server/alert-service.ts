import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import type { BranchWatch, WatchBody } from "../schema";

type Db = SupabaseClient<Database>;

/** The branch's limits and its alerts of the last 30 days; the database checks report.read. */
export async function getBranchWatch(db: Db, branchId: string): Promise<BranchWatch> {
  return unwrap(await db.rpc("branch_watch", { p_branch: branchId })) as unknown as BranchWatch;
}

export async function setBranchWatch(db: Db, branchId: string, body: WatchBody) {
  const { error } = await db.rpc("set_branch_watch", { p_branch: branchId, p_settings: body });
  if (error) throw error;
  return body;
}

export async function checkAlert(db: Db, alertId: string) {
  const { error } = await db.rpc("check_staff_alert", { p_alert: alertId });
  if (error) throw error;
  return { id: alertId };
}
