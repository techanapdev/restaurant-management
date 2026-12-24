import { z } from "zod";
import { PLAN_FEATURES, type PlanFeature, type PlanFeatures, type PlanTerms } from "@rm/platform/billing";
import { Id } from "@/lib/schemas";

export const PlanKey = z.string().regex(/^[a-z0-9_-]{1,40}$/);
export const PlanParams = z.object({ planKey: PlanKey });
export const ShopParams = z.object({ tenantId: Id });

const Cycle = z.enum(["monthly", "yearly"]);
const Branches = z.number("ใส่จำนวนสาขา").int("จำนวนสาขาเป็นจำนวนเต็ม").min(1, "อย่างน้อย 1 สาขา").max(500, "ไม่เกิน 500 สาขา");
/** Baht; null = not offered (a plan) or as the plan (a shop). */
const Price = z.number("ใส่ราคาเป็นตัวเลข").positive("ราคาต้องมากกว่า 0").max(10_000_000, "ราคาสูงเกินไป")
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "ทศนิยมไม่เกิน 2 ตำแหน่ง").nullable();
const featureKeys = PLAN_FEATURES.map((f) => f.key) as [PlanFeature, ...PlanFeature[]];

export const PlanBody = z.object({
  name: z.string().trim().min(1, "ใส่ชื่อแพ็กเกจ").max(40, "ชื่อยาวไม่เกิน 40 ตัวอักษร"),
  branches: Branches,
  /** The prices are for one branch. */
  perBranch: z.boolean(),
  minBranches: Branches,
  monthly: Price,
  yearly: Price,
  features: z.record(z.enum(featureKeys), z.boolean()),
  published: z.boolean(),
}).refine((p) => !p.published || p.monthly !== null || p.yearly !== null, "ใส่ราคารายเดือนหรือรายปีก่อนเปิดขาย")
  .refine((p) => p.minBranches <= p.branches, "จำนวนสาขาขั้นต่ำต้องไม่เกินจำนวนสาขาสูงสุด");
export type PlanBody = z.infer<typeof PlanBody>;

/** One shop's own terms; null or a missing feature = as the plan. */
export const ShopTermsBody = z.object({
  planKey: PlanKey,
  cycle: Cycle,
  branches: Branches.nullable(),
  monthly: Price,
  yearly: Price,
  features: z.partialRecord(z.enum(featureKeys), z.boolean()),
  note: z.string().trim().max(300, "บันทึกยาวไม่เกิน 300 ตัวอักษร"),
  /** Bring the shop to the plan's current terms now, not at its next payment. */
  update: z.boolean(),
});
export type ShopTermsBody = z.infer<typeof ShopTermsBody>;

export interface AdminPlan extends PlanTerms {
  key: string;
  name: string;
  published: boolean;
  updatedAt: string;
  /** Trial and active shops on it. */
  shops: number;
}

/** A payment in baht; null = the cycle is not offered. */
export interface Due { monthly: number | null; yearly: number | null }

export interface PlanChoice extends PlanTerms {
  key: string;
  name: string;
  /** The shop is on it; its own prices then. */
  own: boolean;
  /** What this shop would pay now, for its branches. */
  due: Due;
}

/** A shop's terms today, and from its next payment on (baht). */
export interface ShopTerms {
  planKey: string;
  planName: string;
  cycle: z.infer<typeof Cycle>;
  /** A price only this shop has. */
  special: boolean;
  openBranches: number;
  /** What the next payment comes to. */
  due: Due;
  now: PlanTerms;
  next: PlanTerms;
}

export interface AdminShopTerms extends ShopTerms {
  id: string;
  name: string;
  status: "trial" | "active" | "suspended" | "closed";
  managedBy: "partner" | "platform";
  paidUntil: string | null;
  trialEndsAt: string | null;
  branchesUsed: number;
  deal: { branches: number | null; monthly: number | null; yearly: number | null; features: Partial<PlanFeatures>; note: string | null };
}
