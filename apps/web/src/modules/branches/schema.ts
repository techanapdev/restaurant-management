import { z } from "zod";
import { Id } from "@/lib/schemas";

export const TenantParams = z.object({ tenantId: Id });
export const TenantBranchParams = z.object({ tenantId: Id, branchId: Id });

const name = z.string().trim().min(1, "ต้องใส่ชื่อสาขา").max(80, "ชื่อสาขายาวเกิน 80 ตัวอักษร");
const address = z.string().trim().max(300, "ที่อยู่ยาวเกิน 300 ตัวอักษร");

export const CreateBranchBody = z.object({
  name,
  /** Empty: the database picks the next free code (B02, B03, ...). */
  code: z
    .string()
    .trim()
    .max(20, "รหัสสาขาไม่เกิน 20 ตัว")
    .regex(/^[A-Za-z0-9_-]*$/, "รหัสสาขาใช้ได้เฉพาะ A-Z 0-9 - _")
    .default(""),
  address: address.default(""),
});
export type CreateBranchBody = z.input<typeof CreateBranchBody>;

export const UpdateBranchBody = z.object({ name, address: address.default("") });
export type UpdateBranchBody = z.input<typeof UpdateBranchBody>;

export const BranchActiveBody = z.object({ active: z.boolean() });
export type BranchActiveBody = z.infer<typeof BranchActiveBody>;

export interface BranchRow {
  id: string;
  name: string;
  code: string;
  address: string | null;
  active: boolean;
  createdAt: string;
  /** Parties seated and not yet closed. */
  openTables: number;
  openBills: number;
}

export interface BranchQuota {
  used: number;
  limit: number;
  /** Plan name, e.g. "Growth". */
  plan: string;
}

export interface BranchesOverview {
  quota: BranchQuota;
  branches: BranchRow[];
}
