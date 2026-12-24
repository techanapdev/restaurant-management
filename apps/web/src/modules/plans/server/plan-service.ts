import "server-only";
import { cache } from "react";
import { revalidateTag } from "next/cache";
import type { Database } from "@rm/db";
import { amountDue, planFeatures, type PlanFeature, type PlanFeatures } from "@rm/platform/billing";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import { createClient } from "@/lib/supabase/server";
import { publicPlans } from "@/modules/leads/server/leads-service";
import type { AdminPlan, AdminShopTerms, Due, PlanBody, PlanChoice, ShopTerms, ShopTermsBody } from "../schema";

type Db = SupabaseClient<Database>;

/* Configuration is for platform admins; the database checks. */

export async function listAdminPlans(db: Db): Promise<AdminPlan[]> {
  return unwrap(await db.rpc("admin_plans")) as unknown as AdminPlan[];
}

/** Create (no key) or change a plan; the price list shows it at once. */
export async function savePlan(db: Db, key: string | null, body: PlanBody) {
  const saved = unwrap(await db.rpc("save_plan", {
    // null = new plan, or a cycle that is not offered; the generated types cannot say so.
    p_key: key!, p_name: body.name, p_branches: body.branches, p_monthly: body.monthly!, p_yearly: body.yearly!,
    p_features: body.features, p_published: body.published,
    p_per_branch: body.perBranch, p_min_branches: body.minBranches,
  })) as unknown as { key: string; told: number };
  revalidateTag("plans", { expire: 0 });
  return saved;
}

/** Null when there is no such shop. */
export async function getAdminShopTerms(db: Db, tenantId: string): Promise<AdminShopTerms | null> {
  const res = await db.rpc("admin_shop_terms", { p_tenant: tenantId });
  if (res.error?.code === "PT404") return null;
  return unwrap(res) as unknown as AdminShopTerms;
}

export async function saveShopTerms(db: Db, tenantId: string, body: ShopTermsBody) {
  const { error } = await db.rpc("set_shop_terms", {
    p_tenant: tenantId, p_plan: body.planKey, p_cycle: body.cycle, p_branches: body.branches!, p_monthly: body.monthly!, p_yearly: body.yearly!,
    p_features: body.features, p_note: body.note, p_update: body.update,
  });
  if (error) throw error;
  return { id: tenantId };
}

/** The owner's view of their terms. */
export async function getShopTerms(db: Db, tenantId: string): Promise<ShopTerms> {
  return unwrap(await db.rpc("shop_terms", { p_tenant: tenantId })) as unknown as ShopTerms;
}

/** The price list for one shop: its own plan, hidden or not, at its next price; the others as published. */
export async function planChoices(terms: ShopTerms): Promise<PlanChoice[]> {
  const own: PlanChoice = { key: terms.planKey, name: terms.planName, own: true, due: terms.due, ...terms.next };
  const list = (await publicPlans()) ?? [];
  const choices = list.map((p): PlanChoice => {
    if (p.key === own.key) return own;
    const pay = (price: number | null) => (price === null ? null : amountDue(p, price, terms.openBranches));
    return { ...p, own: false, due: { monthly: pay(p.monthly), yearly: pay(p.yearly) } satisfies Due };
  });
  return choices.includes(own) ? choices : [own, ...choices];
}

/** Whether the shop's plan has a feature. For wording only (the database enforces it), so a failed read says yes. */
export async function planHas(tenantId: string, feature: PlanFeature): Promise<boolean> {
  return (await shopFeatures(tenantId))[feature];
}

/** All of them, read once per request (the menu and the page both ask). */
export const shopFeatures = cache(async (tenantId: string): Promise<PlanFeatures> => {
  const { data } = await (await createClient()).rpc("shop_features", { p_tenant: tenantId });
  return planFeatures(data);
});
