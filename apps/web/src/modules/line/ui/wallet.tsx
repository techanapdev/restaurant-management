"use client";
import { useState } from "react";
import { Button, EmptyState, Field, Icon, Input } from "@/components/ui";
import { offerNotes, offerText } from "../lib/offer";
import type { LineMember } from "../schema";
import { MemberCard } from "./card";

/** Coupons with their codes, and a box to add a code they were given. */
export function Wallet({ coupons, busy, onShow, onAdd }: {
  coupons: LineMember["coupons"];
  busy: boolean;
  /** Show this coupon's QR for the staff to scan. */
  onShow: (coupon: LineMember["coupons"][number]) => void;
  /** Resolves true once the code is kept. */
  onAdd: (code: string) => Promise<boolean>;
}) {
  const [code, setCode] = useState("");
  return (
    <>
      <MemberCard title="คูปองของฉัน">
        {coupons.length === 0 ? (
          <EmptyState icon="receipt" title="ยังไม่มีคูปอง">คูปองจากร้าน จากการแลกแต้ม และจากการชวนเพื่อนจะอยู่ที่นี่</EmptyState>
        ) : (
          <>
            <ul className="divide-y divide-stone-200">
              {coupons.map((c) => {
                const offer = { ...c, maxDiscount: c.maxDiscount ?? null };
                return (
                  <li key={c.code} className="flex items-center justify-between gap-3 py-4">
                    <div className="min-w-0">
                      <p className="text-lg font-semibold">{offerText(offer)}</p>
                      <p className="text-sm text-stone-600">{[c.promotion, ...offerNotes(offer, c.endsAt)].join(" · ")}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-center gap-1">
                      <Button variant="secondary" onClick={() => onShow(c)}><Icon name="qr" size={18} />ใช้คูปอง</Button>
                      <span className="font-mono text-xs font-semibold tracking-wider text-stone-600">{c.code}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="text-sm text-stone-600">กดใช้คูปองแล้วให้พนักงานสแกนตอนเช็กบิล หรือแจ้งเบอร์โทร</p>
          </>
        )}
      </MemberCard>
      <MemberCard>
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void onAdd(code).then((kept) => { if (kept) setCode(""); }); }}>
          <Field label="มีโค้ดส่วนลด" className="min-w-0 flex-1">
            <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={30} placeholder="พิมพ์โค้ด"
              autoComplete="off" className="font-mono uppercase" />
          </Field>
          <Button type="submit" variant="secondary" loading={busy} disabled={code.trim().length < 4}>เก็บโค้ด</Button>
        </form>
      </MemberCard>
    </>
  );
}
