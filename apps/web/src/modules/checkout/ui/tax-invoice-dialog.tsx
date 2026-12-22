"use client";
import { useState } from "react";
import { isValidThaiTaxId } from "@rm/restaurant";
import { Button, Dialog } from "@/components/ui";
import type { TaxInvoiceBody } from "../schema";

export interface TaxInvoiceDialogProps {
  busy: boolean;
  onClose: () => void;
  onIssue: (buyer: TaxInvoiceBody) => void;
}

/** Buyer details for a full tax invoice. The tax id check digit is checked here and on the server. */
export function TaxInvoiceDialog({ busy, onClose, onIssue }: TaxInvoiceDialogProps) {
  const [form, setForm] = useState({ name: "", taxId: "", headOffice: true, branchCode: "", address: "" });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const taxIdOk = isValidThaiTaxId(form.taxId);
  const branchOk = form.headOffice || /^\d{5}$/.test(form.branchCode);
  const valid = form.name.trim() !== "" && form.address.trim() !== "" && taxIdOk && branchOk;

  return (
    <Dialog open title="ออกใบกำกับภาษีเต็มรูป" onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onIssue({ name: form.name, taxId: form.taxId, branchCode: form.headOffice ? "00000" : form.branchCode, address: form.address });
        }}
      >
        <Field label="ชื่อผู้ซื้อ / บริษัท">
          <input value={form.name} maxLength={200} onChange={(e) => set({ name: e.target.value })} className={INPUT} />
        </Field>
        <Field label="เลขประจำตัวผู้เสียภาษี (13 หลัก)" error={form.taxId.length === 13 && !taxIdOk ? "เลขไม่ถูกต้อง ตรวจสอบอีกครั้ง" : null}>
          <input inputMode="numeric" value={form.taxId} onChange={(e) => set({ taxId: e.target.value.replace(/\D/g, "").slice(0, 13) })} className={INPUT} />
        </Field>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={form.headOffice} onChange={() => set({ headOffice: true })} /> สำนักงานใหญ่
          </label>
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={!form.headOffice} onChange={() => set({ headOffice: false })} /> สาขาที่
          </label>
          {!form.headOffice && (
            <input aria-label="รหัสสาขา" inputMode="numeric" placeholder="00001" value={form.branchCode}
              onChange={(e) => set({ branchCode: e.target.value.replace(/\D/g, "").slice(0, 5) })} className="h-9 w-24 rounded-md border border-stone-300 px-2" />
          )}
        </div>
        <Field label="ที่อยู่">
          <textarea value={form.address} maxLength={500} rows={3} onChange={(e) => set({ address: e.target.value })} className={`${INPUT} h-auto py-2`} />
        </Field>
        <p className="text-xs text-stone-500">ออกได้ครั้งเดียวต่อบิล ตรวจสอบข้อมูลให้ถูกต้องก่อนยืนยัน</p>
        <Button type="submit" size="lg" className="w-full" disabled={!valid || busy}>ออกและพิมพ์ใบกำกับภาษี</Button>
      </form>
    </Dialog>
  );
}

const INPUT = "mt-1 h-11 w-full rounded-lg border border-stone-300 px-3";

function Field({ label, error, children }: { label: string; error?: string | null; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm text-stone-600">{label}</span>
      {children}
      {error && <span role="alert" className="text-sm text-red-700">{error}</span>}
    </label>
  );
}
