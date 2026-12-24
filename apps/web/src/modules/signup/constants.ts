/** Shared by the sign-up pages and forms; no zod here so client code may import it. */

/** Free trial length. Mirrors app.trial_days() in the self-signup migration. */
export const TRIAL_DAYS = 14;

/** What a new owner agrees to, shown above the consent box. */
export const SIGNUP_NOTICE = [
  `ทดลองใช้ฟรี ${TRIAL_DAYS} วัน ไม่ต้องใส่บัตร ครบกำหนดแล้วยังไม่ชำระ จะดูข้อมูลได้แต่เปิดบิลใหม่ไม่ได้`,
  "อีเมลนี้ใช้เข้าสู่ระบบและรับแจ้งเรื่องบัญชีเท่านั้น",
  "ข้อมูลลูกค้าของร้านเป็นของร้าน เราเก็บและประมวลผลแทนร้านตามนโยบายการเก็บข้อมูล",
] as const;

/** Field names the sign-up forms report errors on. */
export type SignupField = "email" | "password" | "shopName" | "businessType" | "planKey" | "firstBranchName" | "consent";

export interface SignupState {
  /** What was typed (never the password), so a failed submit keeps it. */
  values?: Partial<Record<Exclude<SignupField, "password" | "consent">, string>>;
  fieldErrors?: Partial<Record<SignupField, string>>;
  error?: string;
  /** Email confirmation is on: the confirmation link went to this address. */
  sentTo?: string;
}

export interface ShopTypeOption {
  value: string;
  label: string;
  description: string;
}

export interface PlanOption {
  key: string;
  name: string;
  branches: number;
  perBranch: boolean;
  minBranches: number;
}
