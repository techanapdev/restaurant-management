/** Shared by the promotions screens and the checkout; no zod so client code may import it. */

export const AUDIENCES = ["code", "coupon", "referral_friend", "referral_reward"] as const;
export type Audience = (typeof AUDIENCES)[number];

export const AUDIENCE_LABEL: Record<Audience, string> = {
  code: "โค้ดส่วนลด",
  coupon: "คูปองใช้ครั้งเดียว",
  referral_friend: "ชวนเพื่อน: ส่วนลดเพื่อนใหม่",
  referral_reward: "ชวนเพื่อน: รางวัลคนชวน",
};

export const AUDIENCE_HINT: Record<Audience, string> = {
  code: "โค้ดเดียวกันให้ทุกคนพิมพ์ เช่น SAVE50 ใส่จำนวนครั้งรวมได้",
  coupon: "ออกโค้ดไม่ซ้ำกัน ใช้ได้ใบละ 1 ครั้ง แจกเป็นชุดหรือให้สมาชิกรายคน",
  referral_friend: "ส่วนลดบิลแรกของสมาชิกใหม่ที่มากับโค้ดชวนเพื่อน",
  referral_reward: "คูปองที่คนชวนได้ หลังเพื่อนจ่ายบิลแรก",
};

export type PromotionState = "active" | "scheduled" | "ended" | "off";

export const STATE_LABEL: Record<PromotionState, string> = {
  active: "ใช้งานอยู่",
  scheduled: "ยังไม่เริ่ม",
  ended: "หมดเวลา",
  off: "ปิดอยู่",
};

/** Whether a promotion can be used right now. */
export function promotionState(p: { active: boolean; startsAt: string | null; endsAt: string | null }, now = Date.now()): PromotionState {
  if (!p.active) return "off";
  if (p.endsAt && new Date(p.endsAt).getTime() <= now) return "ended";
  if (p.startsAt && new Date(p.startsAt).getTime() > now) return "scheduled";
  return "active";
}

export { describeDiscount } from "@/lib/promotions/describe";

/** A member's unused coupon, as the counter shows it. */
export interface MemberCoupon {
  code: string;
  promotion: string;
  kind: "percent" | "amount";
  value: number;
  maxDiscount?: number | null;
  minSubtotal: number;
  endsAt: string | null;
}
