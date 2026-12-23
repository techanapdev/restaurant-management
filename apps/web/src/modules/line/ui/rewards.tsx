"use client";
import { useState } from "react";
import { Badge, Button, Dialog, EmptyState, ErrorNotice } from "@/components/ui";
import { date, num } from "@/lib/format";
import { offerNotes, offerText } from "../lib/offer";
import type { LineMember, MemberReward } from "../schema";
import { MemberCard } from "./card";

const KIND = { earn: "ได้จากบิล", redeem: "ใช้แต้ม", adjust: "ร้านปรับแต้ม" } as const;

/** What points buy, and where the points came from and went. */
export function Rewards({ member, busy, error, onRedeem }: {
  member: LineMember;
  busy: boolean;
  error: string | null;
  /** Resolves true once swapped. `requestId` stays the same when they try again. */
  onRedeem: (reward: MemberReward, requestId: string) => Promise<boolean>;
}) {
  const [picked, setPicked] = useState<{ reward: MemberReward; requestId: string; failed?: boolean } | null>(null);

  return (
    <>
      <MemberCard title="แลกแต้ม">
        {member.rewards.length === 0 ? (
          <EmptyState icon="receipt" title="ยังไม่มีของรางวัล">เมื่อร้านเปิดให้แลกแต้ม ของรางวัลจะอยู่ที่นี่</EmptyState>
        ) : (
          <ul className="divide-y divide-stone-100">
            {member.rewards.map((r) => {
              const short = r.points - member.points;
              return (
                <li key={r.id} className="flex items-center gap-3 py-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- public picture from Storage, already resized */}
                  {r.imageUrl && <img src={r.imageUrl} alt="" loading="lazy" className="size-16 shrink-0 rounded-[var(--brand-radius)] object-cover" />}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{r.promotion}</p>
                    <p className="text-sm text-stone-600">{[offerText(r), ...offerNotes(r, r.endsAt)].join(" · ")}</p>
                    <p className="text-sm text-stone-600">
                      {num(r.points)} แต้ม{r.left !== null && r.left > 0 && ` · เหลือ ${num(r.left)} สิทธิ์`}
                      {short > 0 && r.left !== 0 && !r.locked && ` · ขาดอีก ${num(short)} แต้ม`}
                    </p>
                  </div>
                  {r.left === 0 ? <Badge>หมดแล้ว</Badge> : r.locked ? <Badge>ระดับ {r.minTier} ขึ้นไป</Badge> : (
                    <Button variant="secondary" disabled={busy || short > 0}
                      onClick={() => setPicked({ reward: r, requestId: crypto.randomUUID() })}>แลก</Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </MemberCard>

      <MemberCard title="ประวัติแต้ม">
        {member.history.length === 0 ? <p className="text-sm text-stone-500">ยังไม่มีรายการ</p> : (
          <ul className="divide-y divide-stone-100">
            {member.history.map((h) => (
              <li key={h.id} className="flex items-baseline justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0"><span className="block">{h.note ?? KIND[h.kind]}</span><span className="text-stone-500">{date(h.at)}</span></span>
                <span className="shrink-0 font-semibold tabular-nums">{h.points > 0 ? "+" : "−"}{num(Math.abs(h.points))}</span>
              </li>
            ))}
          </ul>
        )}
      </MemberCard>

      <Dialog open={picked !== null} onClose={() => !busy && setPicked(null)} title="แลกแต้ม"
        description={picked ? `ใช้ ${num(picked.reward.points)} แต้ม แลก “${picked.reward.promotion}” แลกแล้วคืนเป็นแต้มไม่ได้` : undefined}
        footer={<>
          <Button variant="ghost" disabled={busy} onClick={() => setPicked(null)}>ยกเลิก</Button>
          <Button variant="themed" loading={busy} onClick={() => picked && void onRedeem(picked.reward, picked.requestId).then((done) => { setPicked((p) => (done ? null : p && { ...p, failed: true })); })}>แลกเลย</Button>
        </>}>
        {picked?.failed && error && <ErrorNotice message={error} />}
      </Dialog>
    </>
  );
}
