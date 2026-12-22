import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "./errors";
import { unwrap } from "./route";

/**
 * Branch rows are visible tenant-wide (for transfers, reports), so device
 * screens need an explicit check that the caller works at this branch.
 * Answers 404 rather than 403 so branch ids can't be probed.
 */
export async function assertBranchAccess(db: SupabaseClient<Database>, branchId: string, perm = "order.read") {
  const allowed = unwrap(await db.rpc("has_branch_permission", { p_branch: branchId, p_perm: perm }));
  if (!allowed) throw ApiError.notFound("ไม่พบสาขา");
}
