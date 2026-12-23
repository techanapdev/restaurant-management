import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rows as listOf } from "@/lib/api/route";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ShopTypeOption } from "../constants";
import type { ShopForm } from "../schema";

type Db = SupabaseClient<Database>;

/**
 * Shop types for the public sign-up form. Templates are not secret but RLS only lets
 * signed-in users read them, so the cached read uses the service client (no cookies).
 */
export async function publicShopTypes(): Promise<ShopTypeOption[] | null> {
  "use cache";
  cacheTag("shop_templates");
  try {
    const admin = createAdminClient();
    const rows = listOf(await admin.from("shop_templates").select("business_type, name, description").order("sort"));
    cacheLife("hours");
    return rows.map((t) => ({ value: t.business_type, label: t.name, description: t.description }));
  } catch (err) {
    console.error("signup: shop types unavailable", err instanceof Error ? err.message : err);
    cacheLife("minutes");
    return null;
  }
}

export type StartTrialResult = { ok: true; tenantId: string } | { ok: false; message: string };

/**
 * Create the caller's trial shop (start_trial checks the email is confirmed and allows
 * one per account). Messages from the function are written for the owner; anything
 * else becomes a generic one and is logged without personal data.
 */
export async function startTrial(db: Db, shop: ShopForm): Promise<StartTrialResult> {
  const { data, error } = await db.rpc("start_trial", {
    p_name: shop.shopName,
    p_business_type: shop.businessType,
    p_plan_key: shop.planKey,
    p_first_branch_name: shop.firstBranchName || "สาขาหลัก",
  });
  if (error) {
    if (error.code === "P0001") return { ok: false, message: error.message };
    console.error(JSON.stringify({ level: "error", event: "start_trial_failed", code: error.code }));
    return { ok: false, message: "เปิดร้านไม่สำเร็จ ลองใหม่อีกครั้ง" };
  }
  const tenantId = (data as { tenantId?: string } | null)?.tenantId;
  if (!tenantId) return { ok: false, message: "เปิดร้านไม่สำเร็จ ลองใหม่อีกครั้ง" };
  return { ok: true, tenantId };
}

/** The shop draft saved on the account at sign-up, to prefill /signup/shop. */
export function shopDraft(metadata: Record<string, unknown> | undefined): Partial<ShopForm> {
  const d = metadata?.signup_shop;
  if (!d || typeof d !== "object") return {};
  const pick = (k: string) => {
    const v = (d as Record<string, unknown>)[k];
    return typeof v === "string" ? v.slice(0, 80) : undefined;
  };
  return { shopName: pick("shopName"), businessType: pick("businessType") as ShopForm["businessType"], planKey: pick("planKey") };
}

/** Does this account already have a self-service trial shop? Then it goes to /home. */
export async function hasOwnTrial(db: Db, userId: string): Promise<boolean> {
  const { data } = await db.from("tenants").select("id").eq("owner_user_id", userId).eq("self_signup", true).limit(1);
  return (data?.length ?? 0) > 0;
}

export interface TrialStatus {
  status: Database["public"]["Enums"]["tenant_status"];
  planName: string | null;
  branchQuota: number | null;
  trialEndsAt: string | null;
  paidUntil: string | null;
  selfSignup: boolean;
  /** A partner bills this shop, not us. */
  partnerBilled: boolean;
  /** When this was read, for counting days (ms). */
  asOf: number;
}

export async function trialStatus(db: Db, tenantId: string): Promise<TrialStatus | null> {
  const { data } = await db
    .from("tenants")
    .select("status, trial_ends_at, paid_until, self_signup, managed_by, plans(name, branch_quota)")
    .eq("id", tenantId)
    .maybeSingle();
  if (!data) return null;
  return {
    status: data.status,
    planName: data.plans?.name ?? null,
    branchQuota: data.plans?.branch_quota ?? null,
    trialEndsAt: data.trial_ends_at,
    paidUntil: data.paid_until,
    selfSignup: data.self_signup,
    partnerBilled: data.managed_by === "partner",
    asOf: Date.now(),
  };
}

/** Whole days left in the trial, never negative; null when there is no trial end. */
export function trialDaysLeft(trialEndsAt: string | null, now = Date.now()): number | null {
  if (!trialEndsAt) return null;
  return Math.max(0, Math.ceil((new Date(trialEndsAt).getTime() - now) / 86_400_000));
}
