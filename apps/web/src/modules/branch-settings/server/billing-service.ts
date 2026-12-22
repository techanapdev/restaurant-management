import "server-only";
import type { Database, Json } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertBranchAccess } from "@/lib/api/access";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { acceptedPaymentMethods } from "@/modules/checkout/payment-methods";
import { BillingSettings, PayTimingSettings } from "@/modules/pos/schema";
import { DEFAULT_BILLING, DEFAULT_PAY_TIMING } from "@/modules/pos/settings";
import type { BillingPolicyBody, BranchBillingPolicy } from "../schema";

type Db = SupabaseClient<Database>;

/** The branch's bill policy as the POS and checkout read it (same defaults). */
export async function getBranchBilling(db: Db, branchId: string): Promise<BranchBillingPolicy> {
  await assertBranchAccess(db, branchId, "branch.settings");
  const branch = unwrap(await db.from("branches").select("name, settings").eq("id", branchId).maybeSingle());
  if (!branch) throw ApiError.notFound("ไม่พบสาขา");
  const settings = (branch.settings ?? {}) as { billing?: unknown; payTiming?: unknown; payment?: { promptPayId?: unknown } };
  return {
    branchName: branch.name,
    billing: BillingSettings.catch(DEFAULT_BILLING).parse(settings.billing),
    payTiming: PayTimingSettings.catch(DEFAULT_PAY_TIMING).parse(settings.payTiming),
    paymentMethods: acceptedPaymentMethods(settings),
    promptPayConfigured: typeof settings.payment?.promptPayId === "string" && settings.payment.promptPayId !== "",
  };
}

/** Save the policy; the database checks branch.settings and the limits. Bills prepared from now on use it. */
export async function setBranchBilling(db: Db, branchId: string, body: BillingPolicyBody): Promise<BranchBillingPolicy> {
  unwrap(await db.rpc("set_branch_billing", { p_branch: branchId, p_settings: body as unknown as Json }));
  return getBranchBilling(db, branchId);
}
