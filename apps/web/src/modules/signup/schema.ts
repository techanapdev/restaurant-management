import { z } from "zod";
import { BUSINESS_TYPES } from "@/modules/access/schema";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/modules/access/password-policy";
import type { SignupField } from "./constants";

export * from "./constants";

/** The shop part: also the whole form on /signup/shop after confirming the email. */
export const ShopForm = z.object({
  shopName: z.string().trim().min(1, "กรอกชื่อร้าน").max(80, "ชื่อร้านยาวได้ไม่เกิน 80 ตัว"),
  businessType: z.enum(BUSINESS_TYPES, "เลือกประเภทร้าน"),
  planKey: z.string().trim().min(1, "เลือกแพ็กเกจ").max(40),
  firstBranchName: z.string().trim().max(80, "ชื่อสาขายาวได้ไม่เกิน 80 ตัว").optional().default(""),
});
export type ShopForm = z.infer<typeof ShopForm>;

export const SignupForm = ShopForm.extend({
  email: z.email("อีเมลไม่ถูกต้อง").max(200),
  password: z
    .string()
    .min(PASSWORD_MIN, `ตั้งรหัสผ่านอย่างน้อย ${PASSWORD_MIN} ตัว ใช้เป็นวลีที่จำง่ายก็ได้`)
    .max(PASSWORD_MAX, `รหัสผ่านยาวได้ไม่เกิน ${PASSWORD_MAX} ตัว`),
  consent: z.literal("on", "ต้องยอมรับก่อนสมัคร"),
});
export type SignupForm = z.infer<typeof SignupForm>;

/** First message per field, for showing under each input. */
export function fieldErrors(error: z.ZodError): Partial<Record<SignupField, string>> {
  const out: Partial<Record<SignupField, string>> = {};
  for (const issue of error.issues) {
    const key = issue.path[0] as SignupField | undefined;
    if (key && !out[key]) out[key] = issue.message;
  }
  return out;
}
