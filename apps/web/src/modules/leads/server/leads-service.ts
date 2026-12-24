import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { planFeatures } from "@rm/platform/billing";
import { rows as listOf, unwrap } from "@/lib/api/route";
import { createAdminClient } from "@/lib/supabase/admin";
import { LEAD_NOTICE_VERSION } from "../constants";
import { LeadBody, type PublicPlan } from "../schema";

/**
 * Store a lead from the landing page. Runs as service_role because only the
 * (rate-limited) API may add leads; the database trims, folds same-day duplicates
 * and notifies the platform admins. A filled honeypot is accepted and dropped.
 */
export async function submitLead(input: LeadBody): Promise<{ received: true }> {
  const body = LeadBody.parse(input);
  if (body.website) return { received: true };
  const admin = createAdminClient();
  unwrap(
    await admin.rpc("submit_sales_lead", {
      p_shop_name: body.shopName,
      p_contact_name: body.contactName,
      p_phone: body.phone,
      p_email: body.email || undefined,
      p_branch_count: body.branchCount,
      p_plan_key: body.planKey,
      p_message: body.message || undefined,
      p_privacy_notice_version: LEAD_NOTICE_VERSION,
    }),
  );
  return { received: true };
}

/**
 * Plans for the public pricing section. The catalogue is not secret but RLS only lets
 * signed-in users read it, so the cached read uses the service client (no cookies).
 * A failed read is cached briefly so the page recovers without a deploy.
 */
export async function publicPlans(): Promise<PublicPlan[] | null> {
  "use cache";
  cacheTag("plans");
  try {
    const admin = createAdminClient();
    const rows = listOf(
      await admin.from("plans").select("key, name, branch_quota, per_branch, min_branches, monthly_price, yearly_price, features").eq("published", true)
        .order("min_branches").order("monthly_price").order("key"),
    );
    cacheLife("hours");
    return rows.map((p) => ({
      key: p.key,
      name: p.name,
      branches: p.branch_quota,
      perBranch: p.per_branch,
      minBranches: p.min_branches,
      monthly: p.monthly_price,
      yearly: p.yearly_price,
      features: planFeatures(p.features),
    }));
  } catch (err) {
    console.error("landing: plans unavailable", err instanceof Error ? err.message : err);
    cacheLife("minutes");
    return null;
  }
}
