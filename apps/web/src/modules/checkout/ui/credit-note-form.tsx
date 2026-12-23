"use client";
import { useState } from "react";
import { baht, creditRemaining, creditSplit, toBaht, type CreditableInvoice } from "@rm/restaurant";
import { Button, ErrorNotice, Field, Input, Select } from "@/components/ui";
import { thb } from "@/lib/format";
import { PAYMENT_LABELS, PAYMENT_METHODS, type PaymentMethod } from "../payment-methods";
import type { CreditNoteBody } from "../schema";

const REASONS = ["คิดราคาเกิน", "คิดรายการเกิน", "คืนสินค้า"];
const METHODS = PAYMENT_METHODS.map((value) => ({ value, label: PAYMENT_LABELS[value] }));

/** Amount (VAT included), why, and how the money goes back. The database checks it all again. */
export function CreditNoteForm({ invoice, busy, error, onIssue }: {
  /** In satang. */
  invoice: CreditableInvoice;
  busy: boolean;
  error: string | null;
  onIssue: (body: Omit<CreditNoteBody, "id">) => void;
}) {
  const left = creditRemaining(invoice);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const text = amount.replace(/,/g, "").trim();
  const satang = /^\d+(\.\d{0,2})?$/.test(text) ? baht(Number(text)) : null;
  const over = satang !== null && satang > left;
  const split = satang !== null && satang > 0 && !over ? creditSplit(invoice, satang) : null;
  const ok = split !== null && reason.trim() !== "";

  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      if (ok && satang !== null) onIssue({ amount: toBaht(satang), reason: reason.trim(), refundMethod: method });
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Field label="ยอดคืนลูกค้า รวม VAT (บาท)" hint={`ลดหนี้ได้อีก ${thb(toBaht(left))}`} error={over ? `ลดหนี้ได้อีกไม่เกิน ${thb(toBaht(left))}` : null}>
            <Input inputMode="decimal" placeholder="0.00" className="tabular-nums" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Button size="sm" variant="secondary" className="mt-2" onClick={() => setAmount(toBaht(left).toFixed(2))}>เต็มจำนวนที่เหลือ</Button>
        </div>
        <Field label="คืนเงินโดย" hint={method === "cash" ? "หักจากลิ้นชักที่เปิดอยู่" : "บันทึกช่องทางไว้เท่านั้น ต้องคืนเงินให้ลูกค้าเอง"}>
          <Select<PaymentMethod> options={METHODS} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} />
        </Field>
      </div>
      <Field label="เหตุผล">
        <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="เช่น คิดราคาเกิน" />
      </Field>
      <div className="flex flex-wrap gap-2">
        {REASONS.map((r) => (
          <button key={r} type="button" onClick={() => setReason(r)}
            className="h-9 rounded-lg bg-white px-3 text-sm text-stone-700 ring-1 ring-stone-300 hover:bg-stone-50 pointer-coarse:h-11">{r}</button>
        ))}
      </div>
      {split && (
        <dl className="space-y-1 border-t border-stone-200 pt-3 text-sm">
          <Row label="มูลค่าก่อน VAT" value={split.value} />
          <Row label="VAT" value={split.vat} />
          <Row label="รวมลดหนี้" value={split.value + split.vat} strong />
        </dl>
      )}
      <p className="text-sm text-stone-600">ออกแล้วแก้ไขหรือยกเลิกไม่ได้ ยอดคืนนับเป็นของวันนี้ และเจ้าของร้านได้รับแจ้ง</p>
      {error && <ErrorNotice message={error} />}
      <div className="flex justify-end">
        <Button type="submit" loading={busy} disabled={!ok}>ออกและพิมพ์ใบลดหนี้</Button>
      </div>
    </form>
  );
}

function Row({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={strong ? "flex justify-between font-semibold" : "flex justify-between text-stone-600"}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{thb(toBaht(value))}</dd>
    </div>
  );
}
