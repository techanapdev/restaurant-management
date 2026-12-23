"use client";
import { useState } from "react";
import { Button, Icon } from "@/components/ui";
import { describeDiscount } from "@/lib/promotions/describe";
import { thb } from "@/lib/format";
import type { QrPromo } from "../schema";

export interface PromoCodeProps {
  promo: QrPromo | null;
  busy: boolean;
  error: string | null;
  onSet: (code: string | null) => Promise<boolean>;
}

/** Enter a discount code, coupon or friend's code. Staff apply it when the table pays. */
export function PromoCode({ promo, busy, error, onSet }: PromoCodeProps) {
  const [code, setCode] = useState("");
  const clean = code.replace(/\s/g, "").toUpperCase();
  if (!promo) return null;
  if (promo.applied) {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
        <Icon name="check-circle" size={16} className="shrink-0" />พนักงานใส่โปรโมชันในบิลของโต๊ะนี้แล้ว
      </p>
    );
  }
  const entered = promo.entered;
  if (entered) {
    return (
      <div className="rounded-lg border border-stone-200 bg-white p-3 text-sm text-stone-900">
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0">
            โค้ด <span className="font-mono font-semibold tracking-wider">{entered.code}</span>
            {entered.ok && <span> · {entered.promotion}</span>}
          </p>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void onSet(null)}>เอาออก</Button>
        </div>
        {entered.ok ? (
          <ul className="mt-1 space-y-0.5 text-stone-600">
            <li>{describeDiscount(entered)}{entered.minSubtotal > 0 && ` เมื่อยอดถึง ${thb(entered.minSubtotal)}`}</li>
            {entered.needsMember && <li>{entered.referral ? "สำหรับสมาชิกใหม่" : "สำหรับสมาชิก"} แจ้งเบอร์โทรกับพนักงานตอนเช็กบิล</li>}
            <li>พนักงานจะตรวจและหักส่วนลดให้ตอนเช็กบิล</li>
          </ul>
        ) : <p className="mt-1 text-amber-800">{entered.message}</p>}
      </div>
    );
  }
  if (!promo.available) return null;
  return (
    <form className="space-y-1.5" onSubmit={async (e) => { e.preventDefault(); if (clean && (await onSet(clean))) setCode(""); }}>
      <label className="block text-sm">มีโค้ดส่วนลดหรือคูปอง
        <span className="mt-1 flex gap-2">
          <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={24} autoCapitalize="characters" autoComplete="off"
            spellCheck={false} placeholder="เช่น SAVE50" aria-invalid={error ? true : undefined} aria-describedby={error ? "promo-error" : undefined}
            className="h-11 min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-3 uppercase tracking-wide text-stone-900" />
          <Button type="submit" variant="secondary" className="h-11" loading={busy} disabled={clean.length < 4}>ใส่โค้ด</Button>
        </span>
      </label>
      {error && <p id="promo-error" role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}
