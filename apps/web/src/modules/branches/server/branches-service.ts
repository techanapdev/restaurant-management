import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import type { BranchActiveBody, BranchesOverview, CreateBranchBody, UpdateBranchBody } from "../schema";

type Db = SupabaseClient<Database>;

/*
 * Branch management for the owner (brand-wide branch.manage). The database
 * functions check the permission, the plan's branch quota, and refuse closing
 * the last branch or one with open tables/bills; this service only forwards.
 */

export async function getBranchesOverview(db: Db, tenantId: string): Promise<BranchesOverview> {
  return unwrap(await db.rpc("branch_admin_overview", { p_tenant: tenantId })) as unknown as BranchesOverview;
}

export async function createBranch(db: Db, tenantId: string, body: CreateBranchBody) {
  return unwrap(
    await db.rpc("create_branch", {
      p_tenant: tenantId,
      p_name: body.name,
      p_code: body.code || undefined,
      p_address: body.address || undefined,
    }),
  ) as unknown as { id: string; code: string; name: string };
}

/** The branch must belong to `tenantId` (the URL); the function checks access. */
export async function updateBranch(db: Db, tenantId: string, branchId: string, body: UpdateBranchBody) {
  await assertInTenant(db, tenantId, branchId);
  return unwrap(
    await db.rpc("update_branch", { p_branch: branchId, p_name: body.name, p_address: body.address ?? "" }),
  ) as unknown as { id: string; name: string };
}

export async function setBranchActive(db: Db, tenantId: string, branchId: string, body: BranchActiveBody) {
  await assertInTenant(db, tenantId, branchId);
  return unwrap(
    await db.rpc("set_branch_active", { p_branch: branchId, p_active: body.active }),
  ) as unknown as { id: string; active: boolean };
}

/** Keeps the URL honest: a branch id from another shop is "not found" here. */
async function assertInTenant(db: Db, tenantId: string, branchId: string) {
  const row = unwrap(await db.from("branches").select("id").eq("id", branchId).eq("tenant_id", tenantId).maybeSingle());
  if (!row) throw ApiError.notFound("ไม่พบสาขา");
}
