"use client";
import { useState } from "react";
import { Button, Field, Input } from "@/components/ui";
import type { CardInput } from "../lib/omise-js";

const digits = (s: string) => s.replace(/\D/g, "");
const spaced = (s: string) => digits(s).slice(0, 19).replace(/(\d{4})(?=\d)/g, "$1 ");
const slashed = (s: string) => { const d = digits(s).slice(0, 4); return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d; };

/** Card details stay in this form until Omise.js takes them; inputs have no `name` so they can't be posted. */
export function CardForm({ amountLabel, per, busy, onPay }: { amountLabel: string; per: string; busy: boolean; onPay: (card: CardInput, autoRenew: boolean) => void }) {
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvc, setCvc] = useState("");
  const [autoRenew, setAutoRenew] = useState(true);
  const [tried, setTried] = useState(false);
  const month = Number(expiry.slice(0, 2));
  const errors = {
    name: name.trim() ? null : "ใส่ชื่อบนบัตร",
    number: digits(number).length >= 13 ? null : "หมายเลขบัตรไม่ครบ",
    expiry: digits(expiry).length === 4 && month >= 1 && month <= 12 ? null : "เช่น 08/29",
    cvc: /^\d{3,4}$/.test(cvc) ? null : "3 หรือ 4 หลัก",
  };
  const show = (e: string | null) => (tried ? e : null);
  return (
    <form className="space-y-4" noValidate autoComplete="on" onSubmit={(e) => {
      e.preventDefault();
      setTried(true);
      if (Object.values(errors).some(Boolean)) return;
      onPay({ name: name.trim(), number: digits(number), expiration_month: expiry.slice(0, 2), expiration_year: `20${expiry.slice(3)}`, security_code: cvc }, autoRenew);
    }}>
      <Field label="หมายเลขบัตร" error={show(errors.number)}>
        <Input inputMode="numeric" autoComplete="cc-number" placeholder="0000 0000 0000 0000" value={number} onChange={(e) => setNumber(spaced(e.target.value))} />
      </Field>
      <Field label="ชื่อบนบัตร" error={show(errors.name)}>
        <Input autoComplete="cc-name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="หมดอายุ (ดด/ปป)" error={show(errors.expiry)}>
          <Input inputMode="numeric" autoComplete="cc-exp" placeholder="08/29" value={expiry} onChange={(e) => setExpiry(slashed(e.target.value))} />
        </Field>
        <Field label="CVV" error={show(errors.cvc)}>
          <Input inputMode="numeric" autoComplete="cc-csc" maxLength={4} value={cvc} onChange={(e) => setCvc(digits(e.target.value))} />
        </Field>
      </div>
      <label className="flex min-h-11 items-start gap-3 py-1 text-sm text-stone-700">
        <input type="checkbox" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-brand-700" />
        <span>ตัดบัตรใบนี้ทุก{per} <span className="text-stone-500">(ปิดได้ทุกเมื่อที่หน้าแพ็กเกจ)</span></span>
      </label>
      <Button type="submit" size="lg" className="w-full" loading={busy}>ชำระ {amountLabel}</Button>
      <p className="text-sm text-stone-500">ข้อมูลบัตรส่งตรงไปที่ Omise ระบบของเราไม่เห็นและไม่เก็บหมายเลขบัตร</p>
    </form>
  );
}
