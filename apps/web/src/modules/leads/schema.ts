import { z } from "zod";
import { Id } from "@/lib/schemas";

export { LEAD_NOTICE, LEAD_NOTICE_VERSION, LEAD_STATUS_TH, LEAD_STATUSES, type LeadStatus } from "./constants";
import { LEAD_STATUSES, type LeadStatus } from "./constants";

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
  planKey: z.string().regex(/^[a-z_]{1,30}$/).optional(),
  message: z.string().trim().max(1000, "ไม่เกิน 1,000 ตัวอักษร").optional(),
  consent: z.literal(true, { error: "ต้องยอมรับก่อนส่ง" }),
  website: z.string().max(200).optional(),
});
export type LeadBody = z.input<typeof LeadBody>;
export type LeadFieldErrors = Partial<Record<keyof LeadBody, string>>;

export const LeadParams = z.object({ leadId: Id });

export const LeadStatusBody = z.object({ status: z.enum(LEAD_STATUSES) });
export type LeadStatusBody = z.infer<typeof LeadStatusBody>;

export interface Lead {
  id: string;
  shopName: string;
  contactName: string;
  phone: string;
  email: string | null;
  branchCount: number;
  planKey: string | null;
  message: string | null;
  status: LeadStatus;
  createdAt: string;
}

/** A plan as the public landing page shows it (prices in satang). */
export interface PublicPlan {
  key: string;
  name: string;
  branchQuota: number;
  monthly: number;
  yearly: number;
}
