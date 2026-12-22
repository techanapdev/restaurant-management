import { z } from "zod";
import { Id } from "@/lib/schemas";

export const TenantParams = z.object({ tenantId: Id });

const digits = (s: string) => s.replace(/[\s-]/g, "");
export const PayoutBody = z
  .object({
    promptPayId: z.string().max(20).transform(digits)
      .refine((v) => v === "" || /^(0\d{9}|66\d{9}|\d{13}|\d{15})$/.test(v), "พร้อมเพย์ต้องเป็นเบอร์มือถือ 10 หลัก เลข 13 หลัก หรือ e-Wallet 15 หลัก"),
    bankName: z.string().trim().max(80),
    accountName: z.string().trim().max(120),
    accountNumber: z.string().max(20).transform(digits)
      .refine((v) => v === "" || /^\d{10,15}$/.test(v), "เลขบัญชีต้องเป็นตัวเลข 10-15 หลัก"),
  })
  .refine((p) => p.promptPayId !== "" || p.accountNumber !== "", "ใส่พร้อมเพย์หรือเลขบัญชีอย่างน้อยหนึ่งอย่าง");
export type PayoutBody = z.input<typeof PayoutBody>;

export interface Payout {
  promptPayId?: string;
  bankName?: string;
  accountName?: string;
  accountNumber?: string;
}

export interface BranchPayout {
  branchId: string;
  branchName: string;
  payout: Payout;
}

export interface ReadinessCheck {
  key: string;
  label: string;
  ok: boolean;
  branchId?: string;
}

export interface Readiness {
  tenantName: string;
  openedAt: string | null;
  isOwner: boolean;
  ready: boolean;
  checks: ReadinessCheck[];
}
