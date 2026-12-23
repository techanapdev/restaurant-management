"use client";
import { EmptyState, Switch } from "@/components/ui";
import { num } from "@/lib/format";
import { offerNotes, offerText } from "../lib/offer";
import type { LineMember } from "../schema";

/** Points, coupons (with their codes) and the news switch. */
export function MemberHome({ member, busy, onMarketing }: { member: LineMember; busy: boolean; onMarketing: (on: boolean) => void }) {
  return (
    <>
      <section className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--brand-primary)] p-5 text-[var(--brand-primary-fg)]">
        <p className="min-w-0 truncate font-medium">{member.name ?? "สมาชิก"}</p>
        <p className="shrink-0 text-right"><span className="text-3xl font-semibold tabular-nums">{num(member.points)}</span> แต้ม</p>
      </section>
      <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 text-stone-900">
        <h2 className="text-lg font-semibold">คูปองของฉัน</h2>
        {member.coupons.length === 0 ? (
          <EmptyState icon="receipt" title="ยังไม่มีคูปอง">คูปองจากร้านและจากการชวนเพื่อนจะอยู่ที่นี่</EmptyState>
        ) : (
          <ul className="space-y-2">
            {member.coupons.map((c) => {
              const offer = { ...c, maxDiscount: c.maxDiscount ?? null };
              return (
                <li key={c.code} className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-stone-300 p-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{offerText(offer)}</p>
                    <p className="text-sm text-stone-600">{[c.promotion, ...offerNotes(offer, c.endsAt)].join(" · ")}</p>
                  </div>
                  <span className="shrink-0 font-mono text-sm font-semibold tracking-wider">{c.code}</span>
                </li>
              );
            })}
          </ul>
        )}
        {member.coupons.length > 0 && <p className="text-sm text-stone-500">แจ้งเบอร์โทรหรือโค้ดกับพนักงานตอนเช็กบิล</p>}
      </section>
      <section className="rounded-2xl border border-stone-200 bg-white p-5 text-stone-900">
        <Switch label="รับข่าวสารและคูปองทาง LINE" checked={member.marketing} disabled={busy} onChange={onMarketing} className="min-h-11" />
        <p className="text-sm text-stone-500">ปิดแล้วร้านจะไม่ส่งข้อความโปรโมชันหาคุณ แต้มและคูปองที่มียังใช้ได้</p>
      </section>
    </>
  );
}
