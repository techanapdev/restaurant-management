import { z } from "zod";
import { Id } from "@/lib/schemas";
import { AUDIENCES, type Audience } from "./constants";

export * from "./constants";

export const TenantParams = z.object({ tenantId: Id });
export const PromotionParams = z.object({ promotionId: Id });
export const CustomerParams = z.object({ customerId: Id });

const Money = z.number().positive().max(1_000_000).multipleOf(0.01);
const When = z.iso.datetime({ offset: true }).nullable();

export const PromotionBody = z
  .object({
    name: z.string().trim().min(1, "ใส่ชื่อโปรโมชัน").max(60),
    description: z.string().trim().max(300).nullable().default(null),
    audience: z.enum(AUDIENCES),
    kind: z.enum(["percent", "amount"]),
    value: Money,
    maxDiscount: Money.nullable().default(null),
    minSubtotal: z.number().min(0).max(1_000_000).multipleOf(0.01).default(0),
    startsAt: When.default(null),
    endsAt: When.default(null),
    usageLimit: z.number().int().positive().max(1_000_000).nullable().default(null),
    perCustomerLimit: z.number().int().positive().max(1000).nullable().default(null),
    membersOnly: z.boolean().default(false),
    /** For members of this level and above. */
    minTierId: Id.nullable().default(null),
    /** On the member page in LINE (public codes only). */
    showToMembers: z.boolean().default(false),
    combineWithDiscount: z.boolean().default(false),
    combineWithPoints: z.boolean().default(true),
    /** Empty: every branch. */
    branchIds: z.array(Id).max(500).default([]),
    active: z.boolean().default(true),
    /** An uploaded picture's Storage path. */
    imagePath: z.string().max(200).nullable().default(null),
  })
  .refine((p) => p.kind !== "percent" || p.value <= 100, { message: "เปอร์เซ็นต์ต้องไม่เกิน 100", path: ["value"] })
  .refine((p) => p.kind === "percent" || p.maxDiscount === null, { message: "ใส่เพดานได้เฉพาะส่วนลดเป็นเปอร์เซ็นต์", path: ["maxDiscount"] })
  .refine((p) => !p.startsAt || !p.endsAt || p.endsAt > p.startsAt, { message: "วันสิ้นสุดต้องหลังวันเริ่ม", path: ["endsAt"] })
  .transform((p) => {
    const referral = p.audience.startsWith("referral");
    const minTierId = referral ? null : p.minTierId;
    return { ...p, minTierId, showToMembers: p.showToMembers && p.audience === "code", membersOnly: p.membersOnly || referral || minTierId !== null };
  });
export type PromotionBody = z.input<typeof PromotionBody>;
export type PromotionInput = z.output<typeof PromotionBody>;

export const AddCodeBody = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9-]{3,19}$/, "ใช้ A-Z 0-9 และ - ยาว 4-20 ตัว")
    .refine((c) => !/^(REF|RW)/.test(c), "ขึ้นต้นด้วย REF หรือ RW ไม่ได้"),
  maxUses: z.number().int().positive().max(1_000_000).nullable().default(null),
});
export type AddCodeBody = z.input<typeof AddCodeBody>;

export const IssueCouponsBody = z.object({ count: z.number().int().min(1).max(500) });
export type IssueCouponsBody = z.infer<typeof IssueCouponsBody>;

export const ReferralBody = z
  .object({
    enabled: z.boolean(),
    friendPromotionId: Id.nullable(),
    rewardPromotionId: Id.nullable(),
    newMemberDays: z.number().int().min(1).max(365),
    monthlyRewardCap: z.number().int().min(1).max(100),
  })
  .refine((r) => !r.enabled || (r.friendPromotionId && r.rewardPromotionId), {
    message: "เลือกส่วนลดของเพื่อนและรางวัลของคนชวนก่อนเปิด", path: ["enabled"],
  });
export type ReferralBody = z.infer<typeof ReferralBody>;

export const ReportQuery = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
});

export interface Promotion {
  id: string;
  name: string;
  description: string | null;
  audience: Audience;
  kind: "percent" | "amount";
  value: number;
  maxDiscount: number | null;
  minSubtotal: number;
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  membersOnly: boolean;
  minTierId: string | null;
  showToMembers: boolean;
  combineWithDiscount: boolean;
  combineWithPoints: boolean;
  branchIds: string[];
  active: boolean;
  imagePath: string | null;
  /** Paid uses so far. */
  uses: number;
  codes: Array<{ id: string; code: string; uses: number; maxUses: number | null; assigned: boolean }>;
  /** Coupons issued and how many are still unused (coupon and reward promotions). */
  coupons: { issued: number; unused: number };
}

export interface PromotionsPage {
  promotions: Promotion[];
  branches: Array<{ id: string; name: string }>;
  referral: ReferralBody;
}

export interface PromotionReport {
  promotions: Array<{ id: string; name: string; audience: Audience; uses: number; discount: number; sales: number; members: number }>;
  branches: Array<{ branchId: string; name: string; uses: number; discount: number }>;
  referrals: { total: number; rewarded: number; capped: number; referrers: number };
}
