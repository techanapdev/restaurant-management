"use client";
import { useState } from "react";
import { Button } from "@/components/ui";
import type { LoyaltyBody } from "../schema";

const input = "mt-1 block h-11 w-full rounded-lg border border-stone-300 bg-white px-3 text-right tabular-nums";
const DEFAULTS: LoyaltyBody = { enabled: true, bahtPerPoint: 25, pointValue: 1, minRedeem: 10 };

/** Earn rate, point value and minimum redemption. */
export function LoyaltyForm({ initial, busy, disabled, onSave }: {
  initial: LoyaltyBody | null;
  busy: boolean;
  disabled: boolean;
  onSave: (body: LoyaltyBody) => void;
}) {
  const start = initial ?? DEFAULTS;
  const [enabled, setEnabled] = useState(initial ? initial.enabled : false);
  const [earn, setEarn] = useState(String(start.bahtPerPoint));
  const [worth, setWorth] = useState(String(start.pointValue));
  const [min, setMin] = useState(String(start.minRedeem));
  const body = { enabled, bahtPerPoint: Number(earn), pointValue: Number(worth), minRedeem: Math.trunc(Number(min)) };
  const ok = body.bahtPerPoint > 0 && body.pointValue > 0 && body.minRedeem >= 1;
  // What a customer gets back per 100 baht spent, to sanity-check the numbers.
  const back = ok ? ((100 / body.bahtPerPoint) * body.pointValue).toFixed(2) : "-";

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ok) onSave(body); }}>
      <fieldset disabled={disabled} className="space-y-4">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="size-5 accent-amber-700" />
          เปิดใช้แต้มสะสม
        </label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="text-sm text-stone-600">ทุกกี่บาทได้ 1 แต้ม
            <input inputMode="decimal" value={earn} onChange={(e) => setEarn(e.target.value.replace(/[^\d.]/g, ""))} className={input} />
          </label>
          <label className="text-sm text-stone-600">1 แต้มลดได้กี่บาท
            <input inputMode="decimal" value={worth} onChange={(e) => setWorth(e.target.value.replace(/[^\d.]/g, ""))} className={input} />
          </label>
          <label className="text-sm text-stone-600">ใช้ขั้นต่ำครั้งละ (แต้ม)
            <input inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))} className={input} />
          </label>
        </div>
        <p className="text-sm text-stone-600">
          ลูกค้าจ่าย 100 บาท ได้คืนเป็นส่วนลดประมาณ <span className="font-semibold tabular-nums">{back}</span> บาท
          · ได้แต้มเมื่อจ่ายบิลครบ คิดจากยอดสุทธิ (เศษไม่ปัด)
        </p>
        <Button type="submit" disabled={busy || !ok}>บันทึก</Button>
      </fieldset>
    </form>
  );
}
