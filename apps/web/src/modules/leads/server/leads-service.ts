import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { Database } from "@rm/db";
import { baht } from "@rm/restaurant";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rows as listOf, unwrap } from "@/lib/api/route";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { LEAD_NOTICE_VERSION, type LeadStatus } from "../constants";
import { LeadBody, type Lead, type PublicPlan } from "../schema";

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

/** Open leads first, newest first (platform admins only, by RLS). */
export async function listLeads(): Promise<Lead[]> {
  const supabase = await createClient();
  const rows = listOf(
    await supabase
      .from("sales_leads")
      .select("id, shop_name, contact_name, phone, email, branch_count, plan_key, message, status, created_at")
      .order("created_at", { ascending: false })
      .limit(500),
  );
  const open = (s: string) => (s === "new" ? 0 : s === "contacted" ? 1 : 2);
  return rows
    .map((r) => ({
      id: r.id,
      shopName: r.shop_name,
      contactName: r.contact_name,
      phone: r.phone,
      email: r.email,
      branchCount: r.branch_count,
      planKey: r.plan_key,
      message: r.message,
      status: r.status as LeadStatus,
      createdAt: r.created_at,
    }))
    .sort((a, b) => open(a.status) - open(b.status));
}

type Db = SupabaseClient<Database>;

export async function setLeadStatus(db: Db, leadId: string, status: LeadStatus) {
  unwrap(await db.rpc("set_sales_lead_status", { p_lead: leadId, p_status: status }));
  return { status };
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
      await admin.from("plans").select("key, name, branch_quota, monthly_price, yearly_price").order("branch_quota"),
    );
    cacheLife("hours");
    return rows.map((p) => ({
      key: p.key,
      name: p.name,
      branchQuota: p.branch_quota,
      monthly: baht(Number(p.monthly_price)),
      yearly: baht(Number(p.yearly_price)),
    }));
  } catch (err) {
    console.error("landing: plans unavailable", err instanceof Error ? err.message : err);
    cacheLife("minutes");
    return null;
  }
}
