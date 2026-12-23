// The shop's tax details: VAT registration, registered name and tax id, and each branch's
// tax branch number and address. Saved by the database function set_tax_info, which repeats these checks.
import { z } from "zod";
import { isValidThaiTaxId } from "@rm/restaurant";
import { Id, TenantParams } from "@/lib/schemas";

export { TenantParams };

export const TaxInfoBody = z.object({
  vatRegistered: z.boolean(),
  legalName: z.string().trim().max(200),
  taxId: z.string().refine((v) => v === "" || isValidThaiTaxId(v), "เลขประจำตัวผู้เสียภาษีไม่ถูกต้อง"),
  branches: z.array(z.object({
    id: Id,
    /** "00000" = head office; "" = not said yet. */
    branchCode: z.string().regex(/^(\d{5})?$/, "เลขที่สาขา 5 หลัก"),
    address: z.string().trim().max(500),
  })).max(200),
});
export type TaxInfoBody = z.infer<typeof TaxInfoBody>;

export type TaxMissing = "vat" | "legalName" | "taxId" | "address" | "branchCode";

export interface BranchTaxInfo {
  id: string;
  name: string;
  branchCode: string;
  address: string;
  vatMode: "none" | "inclusive" | "exclusive";
  vatRate: number;
  openBills: number;
  /** What this branch still needs before it can issue full tax invoices. */
  missing: TaxMissing[];
}

export interface TaxInfo {
  shopName: string;
  vatRegistered: boolean;
  /** Null until the page was saved once: "not registered" is then only the default, not an answer. */
  savedAt: string | null;
  legalName: string;
  taxId: string;
  canEdit: boolean;
  /** Bills not closed yet, in all branches: VAT registration can't change until there are none. */
  openBills: number;
  branches: BranchTaxInfo[];
}
