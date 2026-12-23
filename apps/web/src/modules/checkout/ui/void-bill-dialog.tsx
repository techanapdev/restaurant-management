"use client";
import { useState } from "react";
import { Button, Dialog, ErrorNotice, Field, Input } from "@/components/ui";
import { cn } from "@/lib/cn";
import { thb } from "@/lib/format";
import type { VoidBody } from "../schema";

const REASONS = ["ลูกค้าขอยกเลิก", "คิดเงินผิด", "รับชำระผิดบิล"];

/** Cancel a paid bill: how the money goes back, and why. Managers only; the database checks. */
export function VoidBillDialog({ total, cashOnly, busy, error, onClose, onVoid }: {
  total: number;
  /** Paid entirely in cash: there is no other way to refund it. */
  cashOnly: boolean;
  busy: boolean;
  error?: string | null;
  onClose: () => void;
  onVoid: (body: VoidBody) => void;
}) {
  const [refund, setRefund] = useState<"original" | "cash">("original");
  const [reason, setReason] = useState("");
  const ok = reason.trim() !== "";
  return (
    <Dialog open title="ยกเลิกบิลที่ชำระแล้ว" description={`คืนเงินลูกค้า ${thb(total)} ยกเลิกแล้วเปลี่ยนกลับไม่ได้`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ok) onVoid({ reason: reason.trim(), refund: cashOnly ? "original" : refund }); }}>
        {!cashOnly && (
          <fieldset className="space-y-2">
            <legend className="mb-1.5 text-sm font-medium text-stone-700">คืนเงินทางไหน</legend>
            {([["original", "คืนทางเดิม", "เช่น โอนคืน หรือยกเลิกรายการที่เครื่องรูดบัตร"], ["cash", "คืนเป็นเงินสด", "หักจากเงินในลิ้นชัก"]] as const).map(([value, label, hint]) => (
              <label key={value} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm", refund === value ? "border-brand-600 bg-brand-50" : "border-stone-200")}>
                <input type="radio" name="refund" checked={refund === value} onChange={() => setRefund(value)} className="mt-0.5 size-4 accent-stone-900" />
                <span><span className="font-medium text-stone-900">{label}</span><span className="block text-stone-500">{hint}</span></span>
              </label>
            ))}
          </fieldset>
        )}
        <Field label="เหตุผล">
          <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="เช่น ลูกค้าขอยกเลิก" />
        </Field>
        <div className="flex flex-wrap gap-2">
          {REASONS.map((r) => (
            <button key={r} type="button" onClick={() => setReason(r)}
              className="h-9 rounded-full bg-white px-3 text-sm text-stone-700 ring-1 ring-stone-300 hover:bg-stone-50 pointer-coarse:h-11">{r}</button>
          ))}
        </div>
        <ul className="list-disc space-y-1 rounded-lg bg-stone-50 py-3 pl-8 pr-3 text-sm text-stone-600">
          <li>คูปองหรือโค้ดในบิลกลับมาใช้ได้อีก และแต้มที่ใช้ถูกคืนให้สมาชิก</li>
          <li>แต้มที่ได้จากบิลนี้ถูกหักคืน</li>
          <li>เจ้าของร้านได้รับการแจ้งเตือน</li>
        </ul>
        {error && <ErrorNotice message={error} />}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={onClose}>ไม่ยกเลิก</Button>
          <Button type="submit" variant="danger" loading={busy} disabled={!ok}>ยกเลิกบิลและคืนเงิน</Button>
        </div>
      </form>
    </Dialog>
  );
}
