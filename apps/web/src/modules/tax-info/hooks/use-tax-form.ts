"use client";
import { useState } from "react";
import { isValidThaiTaxId } from "@rm/restaurant";
import type { TaxInfo, TaxInfoBody } from "../schema";

export interface BranchDraft {
  id: string;
  name: string;
  /** Null: not said yet. */
  headOffice: boolean | null;
  code: string;
  address: string;
}

const draftOf = (info: TaxInfo) => ({
  registered: info.vatRegistered || info.savedAt !== null ? info.vatRegistered : null,
  legalName: info.legalName,
  taxId: info.taxId,
  branches: info.branches.map((b): BranchDraft => ({
    id: b.id, name: b.name, address: b.address,
    headOffice: b.branchCode === "" ? null : b.branchCode === "00000",
    code: b.branchCode === "00000" ? "" : b.branchCode,
  })),
});

/** What is typed, whether it can be saved, and whether saving would change how bills are charged. */
export function useTaxForm(info: TaxInfo) {
  const [draft, setDraft] = useState(() => draftOf(info));
  const set = (patch: Partial<Omit<typeof draft, "branches">>) => setDraft((d) => ({ ...d, ...patch }));
  const setBranch = (id: string, patch: Partial<BranchDraft>) =>
    setDraft((d) => ({ ...d, branches: d.branches.map((b) => (b.id === id ? { ...b, ...patch } : b)) }));

  const { registered, legalName, taxId, branches } = draft;
  const taxIdError = taxId !== "" && !isValidThaiTaxId(taxId) ? "เลขไม่ถูกต้อง ตรวจสอบอีกครั้ง" : null;
  const codeError = (b: BranchDraft) =>
    b.headOffice === false && !/^\d{5}$/.test(b.code) ? "ใส่ตัวเลข 5 หลัก"
      : b.headOffice === false && b.code === "00000" ? "00000 คือสำนักงานใหญ่" : null;
  const valid = registered !== null && !taxIdError && branches.every((b) => !codeError(b))
    && (!registered || (legalName.trim() !== "" && taxId !== ""));
  /** Same rule as set_tax_info. */
  const vatChanges = registered !== null
    && (registered !== info.vatRegistered || (!registered && info.branches.some((b) => b.vatMode !== "none")));

  const body = (): TaxInfoBody => ({
    vatRegistered: registered === true, legalName: legalName.trim(), taxId,
    branches: branches.map((b) => ({
      id: b.id, address: b.address.trim(),
      branchCode: b.headOffice === null ? "" : b.headOffice ? "00000" : b.code,
    })),
  });
  return { draft, set, setBranch, taxIdError, codeError, valid, vatChanges, body };
}
