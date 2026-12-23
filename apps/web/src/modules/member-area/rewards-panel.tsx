"use client";
import { useState } from "react";
import { Badge, Button, Dialog, EmptyState } from "@/components/ui";
import { num } from "@/lib/format";
import * as areaApi from "./api-client";
import { useSave } from "@/hooks/use-save";
import type { Reward } from "./schema";
import { RewardForm } from "./ui/reward-form";

/** Coupons members get for points, on their page in LINE. */
export function RewardsPanel({ tenantId, rewards, coupons, onNewCoupon }: {
  tenantId: string;
  rewards: Reward[];
  /** The shop's coupon promotions. */
  coupons: ReadonlyArray<{ id: string; name: string; offer: string; usable: boolean }>;
  onNewCoupon: () => void;
}) {
  const { save, busy, error, clear } = useSave();
  const [editing, setEditing] = useState<Reward | "new" | null>(null);
  const free = coupons.filter((c) => c.usable && !rewards.some((r) => r.promotionId === c.id));
  const open = (e: Reward | "new") => { clear(); setEditing(e); };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-600">สมาชิกแลกเองได้ในหน้า LINE ของร้าน แล้วได้คูปองส่วนตัวใช้ครั้งเดียว</p>
        {rewards.length > 0 && <Button disabled={free.length === 0} onClick={() => open("new")}>เพิ่มของรางวัล</Button>}
      </div>
      {rewards.length > 0 && free.length === 0 && (
        <p className="text-sm text-stone-500">คูปองที่มีเป็นของรางวัลครบแล้ว <button type="button" className="underline underline-offset-2" onClick={onNewCoupon}>สร้างคูปองใหม่</button> ก่อนเพิ่ม</p>
      )}
      {rewards.length === 0 ? (
        <EmptyState title="ยังไม่มีของรางวัล" icon="receipt"
          action={free.length > 0 ? <Button onClick={() => open("new")}>เพิ่มของรางวัลแรก</Button> : <Button onClick={onNewCoupon}>สร้างคูปองก่อน</Button>}>
          เลือกคูปองที่มีและกำหนดว่าใช้กี่แต้มแลก
        </EmptyState>
      ) : (
        <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white px-5">
          {rewards.map((r) => {
            const c = coupons.find((x) => x.id === r.promotionId);
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-4">
                <div className="min-w-0 flex-1 basis-52">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-stone-900">
                    {c?.name}
                    {!r.active ? <Badge>ปิดอยู่</Badge> : !c?.usable ? <Badge tone="warn">คูปองปิดหรือหมดเวลา</Badge> : r.stock === 0 ? <Badge tone="warn">หมดแล้ว</Badge> : <Badge tone="success">เปิดให้แลก</Badge>}
                  </p>
                  <p className="text-sm text-stone-500">
                    {[c?.offer, r.stock === null ? "ไม่จำกัดจำนวน" : `เหลือ ${num(r.stock)} สิทธิ์`, `แลกแล้ว ${num(r.redeemed)} ครั้ง`].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <p className="text-sm text-stone-600"><span className="text-lg font-semibold tabular-nums text-stone-900">{num(r.points)}</span> แต้ม</p>
                <Button size="sm" variant="secondary" onClick={() => open(r)}>แก้ไข</Button>
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={editing !== null} onClose={() => !busy && setEditing(null)} title={editing === "new" ? "เพิ่มของรางวัล" : "แก้ไขของรางวัล"}>
        {editing && (
          <RewardForm key={editing === "new" ? "new" : editing.id} initial={editing === "new" ? undefined : editing}
            coupons={editing === "new" ? free : coupons.filter((c) => c.id === editing.promotionId)} busy={busy} error={error} onCancel={() => setEditing(null)}
            onSubmit={({ promotionId, ...body }) => void save("บันทึกของรางวัลแล้ว", () =>
              editing === "new" ? areaApi.createReward(tenantId, { promotionId, ...body }) : areaApi.updateReward(editing.id, body)).then((ok) => { if (ok) setEditing(null); })} />
        )}
      </Dialog>
    </section>
  );
}
