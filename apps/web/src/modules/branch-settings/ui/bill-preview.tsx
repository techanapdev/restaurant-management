"use client";
import { useState } from "react";
import { baht, computeBill, toBaht, type BillPolicy } from "@rm/restaurant";
import { Field, Input } from "@/components/ui";
import { thb } from "@/lib/format";

const pct = (rate: number) => `${Math.round(rate * 10_000) / 100}%`;

/** A sample bill under the policy being edited, from the same computeBill the POS uses. */
export function BillPreview({ policy }: { policy: BillPolicy | null }) {
  const [amountText, setAmountText] = useState("100");
  const amount = Number(amountText);
  const validAmount = amountText !== "" && Number.isFinite(amount) && amount >= 0 && amount <= 1_000_000;
  const t = policy && validAmount ? computeBill([{ qty: 1, unitPrice: baht(amount) }], policy) : null;

  return (
    <div className="space-y-4">
      <Field label="ค่าอาหารตัวอย่าง (บาท)">
        <Input inputMode="decimal" value={amountText} className="tabular-nums"
          onChange={(e) => setAmountText(e.target.value.replace(/[^\d.]/g, ""))} />
      </Field>
      {!t || !policy ? (
        <p className="text-sm text-stone-500">กรอกตัวเลขให้ถูกต้องเพื่อดูตัวอย่าง</p>
      ) : (
        <dl className="space-y-2 text-sm">
          <Row label="ค่าอาหาร" value={thb(toBaht(t.subtotal))} />
          <Row label={`ค่าบริการ ${pct(policy.serviceChargeRate)}`} value={thb(toBaht(t.serviceCharge))} muted={t.serviceCharge === 0} />
          {policy.vatMode === "exclusive" && <Row label={`VAT ${pct(policy.vatRate)} (บวกเพิ่ม)`} value={thb(toBaht(t.vat))} />}
          <div className="border-t border-stone-200 pt-2">
            <Row label="ลูกค้าจ่าย" value={thb(toBaht(t.total))} strong />
          </div>
          {policy.vatMode === "inclusive" && <Row label={`รวม VAT ${pct(policy.vatRate)} แล้ว`} value={thb(toBaht(t.vat))} muted />}
          {policy.vatMode === "none" && <p className="text-stone-500">ไม่คิด VAT</p>}
        </dl>
      )}
    </div>
  );
}

function Row({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? "text-lg font-semibold text-stone-900" : muted ? "text-stone-500" : "text-stone-700"}`}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
