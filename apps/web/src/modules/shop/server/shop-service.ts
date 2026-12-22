import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rows, unwrap } from "@/lib/api/route";
import type { BranchPayout, Payout, PayoutBody, Readiness } from "../schema";

type Db = SupabaseClient<Database>;

/*
 * Opening the shop and payout details. The database decides who may do what
 * (before opening: the setup team and managers; after: the owner only) and
 * notifies the owners of every payout change, whichever path wrote it.
 */

export async function getReadiness(db: Db, tenantId: string): Promise<Readiness> {
  return unwrap(await db.rpc("shop_readiness", { p_tenant: tenantId })) as unknown as Readiness;
}

export async function openShop(db: Db, tenantId: string): Promise<Readiness> {
  return unwrap(await db.rpc("open_shop", { p_tenant: tenantId })) as unknown as Readiness;
}

export async function listBranchPayouts(db: Db, tenantId: string): Promise<BranchPayout[]> {
  return rows(
    await db.from("branches").select("id, name, settings").eq("tenant_id", tenantId).eq("active", true).order("name"),
  ).map((b) => ({
    branchId: b.id,
    branchName: b.name,
    payout: (((b.settings ?? {}) as { payment?: Payout }).payment ?? {}),
  }));
}

/** `body` is already parsed (digits only); empty strings mean "not set". */
export async function setBranchPayout(db: Db, branchId: string, body: PayoutBody): Promise<Payout> {
  return unwrap(await db.rpc("set_branch_payout", { p_branch: branchId, p_payment: body })) as unknown as Payout;
}
