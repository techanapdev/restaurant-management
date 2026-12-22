"use client";
import { useState } from "react";
import { baht, cashSuggestions, changeDue, isPromptPayId, promptPayPayload, toBaht } from "@rm/restaurant";
import { Badge, Button, PillTabs } from "@/components/ui";
import { useQrImage } from "@/hooks/use-qr-image";
import { thb, time } from "@/lib/format";
import type { Bill, BillPayment } from "../schema";
import { PAYMENT_LABELS, PAYMENT_METHODS, type PaymentMethod } from "../payment-methods";

export interface PaymentPanelProps {
  bill: Bill;
  title: string;
  promptPayId: string | null;
  /** Methods the branch takes (bill policy); never empty. */
  methods: readonly PaymentMethod[];
  busy: boolean;
  onPay: (p: { method: PaymentMethod; amount: number; reference: string | null; change: number }) => void;
  onConfirm: (payment: BillPayment, accept: boolean) => void;
}

/** Take payment for one bill: method, amount, change, PromptPay QR, pending confirmations. */
export function PaymentPanel({ bill, title, promptPayId, methods, busy, onPay, onConfirm }: PaymentPanelProps) {
  const remaining = Math.max(0, Math.round((bill.total - bill.paid - bill.pending) * 100) / 100);
  const [method, setMethod] = useState<PaymentMethod>(methods[0] ?? "cash");
  const [amountText, setAmountText] = useState("");
  const [tenderedText, setTenderedText] = useState("");
  const [reference, setReference] = useState("");

  const amount = amountText === "" ? remaining : Number(amountText);
  const tendered = tenderedText === "" ? amount : Number(tenderedText);
  const change = method === "cash" ? toBaht(changeDue(baht(tendered), baht(amount))) : 0;
  const amountValid = amount > 0 && amount <= remaining && (method !== "cash" || tendered >= amount);
  const qrPayload = method === "promptpay" && promptPayId && isPromptPayId(promptPayId) && amountValid
    ? promptPayPayload(promptPayId, baht(amount)) : null;
  const qr = useQrImage(qrPayload);
  const pending = bill.payments.filter((p) => p.status === "pending");

  return (
    <div className="flex h-full flex-col gap-4">
      <header>
        <h2 className="text-lg font-semibold">รับชำระ · {title}</h2>
        <p className="text-3xl font-bold tabular-nums">{thb(remaining)}</p>
        <p className="text-sm text-stone-500">ยอดค้าง (ยอดสุทธิ {thb(bill.total)})</p>
      </header>

      {pending.length > 0 && (
        <section aria-label="รอยืนยัน" className="space-y-2 rounded-lg bg-amber-50 p-3">
          <h3 className="text-sm font-medium text-amber-900">รอยืนยันว่าได้รับเงิน</h3>
          {pending.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm">{PAYMENT_LABELS[p.method]} {thb(p.amount)} · {time(p.createdAt)}</span>
              <span className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => onConfirm(p, false)}>ไม่ได้รับ</Button>
                <Button size="sm" disabled={busy} onClick={() => onConfirm(p, true)}>ได้รับแล้ว</Button>
              </span>
            </div>
          ))}
        </section>
      )}

      {remaining > 0 && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!amountValid) return;
            onPay({ method, amount, reference: reference.trim() || null, change });
            setAmountText("");
            setTenderedText("");
            setReference("");
          }}
        >
          <PillTabs<PaymentMethod>
            label="วิธีชำระ"
            options={(methods.length > 0 ? methods : PAYMENT_METHODS).map((m) => ({ value: m, label: PAYMENT_LABELS[m] }))}
            value={method}
            onChange={setMethod}
          />

          <label className="block">
            <span className="text-sm text-stone-600">ยอดที่ชำระด้วยวิธีนี้ (ชำระบางส่วนได้)</span>
            <input inputMode="decimal" value={amountText} placeholder={remaining.toFixed(2)}
              onChange={(e) => setAmountText(e.target.value.replace(/[^\d.]/g, ""))}
              className="mt-1 h-11 w-full rounded-lg border border-stone-300 px-3 text-lg tabular-nums" />
          </label>

          {method === "cash" && (
            <div className="space-y-2">
              <span className="text-sm text-stone-600">รับเงินมา</span>
              <div className="flex flex-wrap gap-2">
                {cashSuggestions(baht(amount)).map((s) => (
                  <Button key={s} size="sm" variant={baht(tendered) === s ? "primary" : "secondary"} onClick={() => setTenderedText(String(toBaht(s)))}>
                    {thb(toBaht(s))}
                  </Button>
                ))}
              </div>
              <input inputMode="decimal" aria-label="รับเงินมา" value={tenderedText} placeholder="จำนวนอื่น"
                onChange={(e) => setTenderedText(e.target.value.replace(/[^\d.]/g, ""))}
                className="h-11 w-full rounded-lg border border-stone-300 px-3 tabular-nums" />
              <p className="text-lg">เงินทอน <span className="font-semibold tabular-nums">{thb(change)}</span></p>
            </div>
          )}

          {method === "promptpay" && (
            <div className="grid place-items-center gap-2">
              {!promptPayId ? (
                <p className="text-sm text-red-700">สาขานี้ยังไม่ได้ตั้งค่าเลขพร้อมเพย์</p>
              ) : qr ? (
                // eslint-disable-next-line @next/next/no-img-element -- generated data URL
                <img src={qr} alt={`QR พร้อมเพย์ ${thb(amount)}`} className="h-56 w-56" />
              ) : (
                <div className="h-56 w-56 animate-pulse rounded-lg bg-stone-100" />
              )}
              <p className="text-center text-sm text-stone-500">ให้ลูกค้าสแกนจ่าย แล้วกดยืนยันเมื่อเห็นเงินเข้าบัญชี</p>
            </div>
          )}

          {(method === "card" || method === "transfer") && (
            <input value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)}
              placeholder={method === "card" ? "เลขอ้างอิงจากเครื่องรูดบัตร (ถ้ามี)" : "เลขอ้างอิงการโอน (ถ้ามี)"}
              className="h-11 w-full rounded-lg border border-stone-300 px-3" />
          )}

          <Button type="submit" size="lg" className="w-full" disabled={!amountValid || busy}>
            {method === "cash" || method === "card" ? `รับชำระ ${thb(amount)}` : `บันทึกรอยืนยัน ${thb(amount)}`}
          </Button>
        </form>
      )}

      {bill.payments.some((p) => p.status !== "pending") && (
        <ul className="mt-auto space-y-1 text-sm text-stone-600">
          {bill.payments.filter((p) => p.status !== "pending").map((p) => (
            <li key={p.id} className="flex justify-between">
              <span>{PAYMENT_LABELS[p.method]} · {time(p.createdAt)}</span>
              <span className="flex items-center gap-2 tabular-nums">
                {p.status === "rejected" && <Badge tone="danger">ไม่ได้รับ</Badge>}
                {thb(p.amount)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
