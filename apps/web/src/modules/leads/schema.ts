import { z } from "zod";
import type { PlanTerms } from "@rm/platform/billing";

export { LEAD_NOTICE, LEAD_NOTICE_VERSION } from "./constants";

const Phone = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\+?[0-9]{9,15}$/, "กรอกเบอร์โทร 9-15 หลัก"));

/** Body of POST /api/v1/leads. `website` is a honeypot: people never see or fill it. */
export const LeadBody = z.object({
  shopName: z.string().trim().min(1, "กรอกชื่อร้าน").max(120, "ชื่อร้านยาวเกินไป"),
  contactName: z.string().trim().min(1, "กรอกชื่อผู้ติดต่อ").max(100, "ชื่อยาวเกินไป"),
  phone: Phone,
  email: z.union([z.literal(""), z.email("อีเมลไม่ถูกต้อง").max(200)]).optional(),
  branchCount: z.coerce.number().int().min(1, "อย่างน้อย 1 สาขา").max(500, "ไม่เกิน 500 สาขา"),
  planKey: z.string().regex(/^[a-z0-9_-]{1,40}$/).optional(),
  message: z.string().trim().max(1000, "ไม่เกิน 1,000 ตัวอักษร").optional(),
  consent: z.literal(true, { error: "ต้องยอมรับก่อนส่ง" }),
  website: z.string().max(200).optional(),
});
export type LeadBody = z.input<typeof LeadBody>;
export type LeadFieldErrors = Partial<Record<keyof LeadBody, string>>;

/** A plan as the public landing page shows it (prices in baht). */
export interface PublicPlan extends PlanTerms {
  key: string;
  name: string;
}
