import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import { removePublicImage } from "@/lib/images/storage";
import type {
  AddCodeBody, Audience, MemberCoupon, Promotion, PromotionInput, PromotionReport, PromotionsPage, ReferralBody,
} from "../schema";

type Db = SupabaseClient<Database>;

/*
 * Promotions and the referral program are written through RLS (promo.manage,
 * brand level). Codes, coupons, uses and referrals change only through
 * database functions, which also enforce every rule at the counter.
 */

const DEFAULT_REFERRAL: ReferralBody = {
  enabled: false, friendPromotionId: null, rewardPromotionId: null, newMemberDays: 30, monthlyRewardCap: 10,
};

export async function getPromotionsPage(db: Db, tenantId: string): Promise<PromotionsPage> {
  const [promos, branches, codes, uses, program] = await Promise.all([
    db.from("promotions").select("*, promotion_branches(branch_id)").eq("tenant_id", tenantId)
      .order("active", { ascending: false }).order("created_at", { ascending: false }).then(rows),
    db.from("branches").select("id, name").eq("tenant_id", tenantId).order("name").then(rows),
    db.from("promotion_codes").select("id, promotion_id, code, uses, max_uses, customer_id, source, revoked_at").eq("tenant_id", tenantId)
      .order("created_at").then(rows),
    db.from("promotion_redemptions").select("promotion_id").eq("tenant_id", tenantId).then(rows),
    db.from("referral_programs").select("*").eq("tenant_id", tenantId).maybeSingle(),
  ]);
  const useCount = new Map<string, number>();
  for (const u of uses) useCount.set(u.promotion_id, (useCount.get(u.promotion_id) ?? 0) + 1);
  const r = unwrap(program);

  return {
    promotions: promos.map((p) => {
      const mine = codes.filter((c) => c.promotion_id === p.id);
      // Shared codes are listed; coupons (one-use, possibly personal) only counted.
      const coupons = mine.filter((c) => c.source !== "manual");
      return {
        id: p.id,
        name: p.name,
        description: p.description,
        audience: p.audience as Audience,
        kind: p.kind as "percent" | "amount",
        value: Number(p.value),
        maxDiscount: p.max_discount === null ? null : Number(p.max_discount),
        minSubtotal: Number(p.min_subtotal),
        startsAt: p.starts_at,
        endsAt: p.ends_at,
        usageLimit: p.usage_limit,
        perCustomerLimit: p.per_customer_limit,
        membersOnly: p.members_only,
        minTierId: p.min_tier_id,
        showToMembers: p.show_to_members,
        combineWithDiscount: p.combine_with_discount,
        combineWithPoints: p.combine_with_points,
        branchIds: p.all_branches ? [] : p.promotion_branches.map((b) => b.branch_id),
        active: p.active,
        imagePath: p.image_path,
        uses: useCount.get(p.id) ?? 0,
        codes: mine.filter((c) => c.source === "manual")
          .map((c) => ({ id: c.id, code: c.code, uses: c.uses, maxUses: c.max_uses, assigned: c.customer_id !== null })),
        coupons: { issued: coupons.length, unused: coupons.filter((c) => !c.revoked_at && c.uses < (c.max_uses ?? Infinity)).length },
      } satisfies Promotion;
    }),
    branches,
    referral: r
      ? { enabled: r.enabled, friendPromotionId: r.friend_promotion_id, rewardPromotionId: r.reward_promotion_id,
          newMemberDays: r.new_member_days, monthlyRewardCap: r.monthly_reward_cap }
      : DEFAULT_REFERRAL,
  };
}

const columns = (b: PromotionInput) => ({
  name: b.name,
  description: b.description || null,
  kind: b.kind,
  value: b.value,
  max_discount: b.maxDiscount,
  min_subtotal: b.minSubtotal,
  starts_at: b.startsAt,
  ends_at: b.endsAt,
  usage_limit: b.usageLimit,
  per_customer_limit: b.perCustomerLimit,
  members_only: b.membersOnly,
  min_tier_id: b.minTierId,
  show_to_members: b.showToMembers,
  combine_with_discount: b.combineWithDiscount,
  combine_with_points: b.combineWithPoints,
  all_branches: b.branchIds.length === 0,
  active: b.active,
  image_path: b.imagePath,
});

async function setBranches(db: Db, tenantId: string, promotionId: string, branchIds: string[]) {
  unwrap(await db.from("promotion_branches").delete().eq("promotion_id", promotionId));
  if (branchIds.length > 0) {
    unwrap(await db.from("promotion_branches")
      .insert(branchIds.map((branch_id) => ({ promotion_id: promotionId, tenant_id: tenantId, branch_id }))));
  }
}

export async function createPromotion(db: Db, tenantId: string, body: PromotionInput) {
  const row = unwrap(await db.from("promotions")
    .insert({ tenant_id: tenantId, audience: body.audience, ...columns(body) }).select("id").single());
  if (!row) throw new ApiError(403, "forbidden", "ไม่มีสิทธิ์ตั้งโปรโมชัน");
  await setBranches(db, tenantId, row.id, body.branchIds);
  return row;
}

/** The audience never changes (codes already handed out depend on it). */
export async function updatePromotion(db: Db, promotionId: string, body: PromotionInput) {
  const before = unwrap(await db.from("promotions").select("image_path").eq("id", promotionId).maybeSingle());
  const row = unwrap(await db.from("promotions").update(columns(body)).eq("id", promotionId)
    .select("id, tenant_id").maybeSingle());
  if (!row) throw ApiError.notFound("ไม่พบโปรโมชัน");
  if (before?.image_path && before.image_path !== body.imagePath) await removePublicImage(db, before.image_path, "promotion_image_cleanup_failed");
  await setBranches(db, row.tenant_id, row.id, body.branchIds);
  return { id: row.id };
}

export async function addCode(db: Db, promotionId: string, body: { code: string; maxUses: number | null }) {
  const id = unwrap(await db.rpc("add_promo_code", {
    p_promotion: promotionId, p_code: body.code, p_max_uses: body.maxUses as number, /* null: unlimited */
  }));
  return { id };
}
export type { AddCodeBody };

/** New single-use codes, returned once so they can be printed or sent. */
export async function issueCoupons(db: Db, promotionId: string, count: number) {
  const codes = unwrap(await db.rpc("issue_coupons", { p_promotion: promotionId, p_count: count }));
  return { codes: codes ?? [] };
}

export async function saveReferral(db: Db, tenantId: string, body: ReferralBody) {
  unwrap(await db.from("referral_programs").upsert({
    tenant_id: tenantId,
    enabled: body.enabled,
    friend_promotion_id: body.friendPromotionId,
    reward_promotion_id: body.rewardPromotionId,
    new_member_days: body.newMemberDays,
    monthly_reward_cap: body.monthlyRewardCap,
  }));
  return { tenantId };
}

/** Uses between two Bangkok dates, both included. */
export async function promotionReport(db: Db, tenantId: string, from: string, to: string): Promise<PromotionReport> {
  const end = new Date(`${to}T00:00:00+07:00`);
  end.setUTCDate(end.getUTCDate() + 1);
  const data = unwrap(await db.rpc("promotion_report", {
    p_tenant: tenantId, p_from: `${from}T00:00:00+07:00`, p_to: end.toISOString(),
  })) as unknown as PromotionReport;
  const n = (v: unknown) => Number(v ?? 0);
  return {
    promotions: data.promotions.map((p) => ({ ...p, uses: n(p.uses), discount: n(p.discount), sales: n(p.sales), members: n(p.members) })),
    branches: data.branches.map((b) => ({ ...b, uses: n(b.uses), discount: n(b.discount) })),
    referrals: { total: n(data.referrals.total), rewarded: n(data.referrals.rewarded), capped: n(data.referrals.capped), referrers: n(data.referrals.referrers) },
  };
}

/** For the counter: the member's unused coupons. */
export async function memberCoupons(db: Db, customerId: string): Promise<MemberCoupon[]> {
  const list = unwrap(await db.rpc("member_coupons", { p_customer: customerId })) as unknown as MemberCoupon[] | null;
  return (list ?? []).map((c) => ({ ...c, value: Number(c.value), maxDiscount: c.maxDiscount == null ? null : Number(c.maxDiscount), minSubtotal: Number(c.minSubtotal) }));
}

/** The member's referral code (made on first ask). */
export async function memberReferralCode(db: Db, customerId: string) {
  return { code: unwrap(await db.rpc("member_referral_code", { p_customer: customerId })) as string };
}
