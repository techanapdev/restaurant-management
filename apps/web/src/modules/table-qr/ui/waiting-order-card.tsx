import { useState } from "react";
import { waitedLabel } from "@rm/restaurant";
import { Button } from "@/components/ui";
import { thb } from "@/lib/format";
import type { WaitingOrder } from "../schema";

/** The customer reads these. */
const REASONS = ["กรุณาเรียกพนักงานที่โต๊ะ", "สั่งซ้ำกับรายการก่อนหน้า", "บางเมนูหมดแล้ว"];

/** One waiting order: what was asked for, and take it or not. */
export function WaitingOrderCard({ order, now, busy, onAccept, onRefuse }: {
  order: WaitingOrder;
  now: number;
  busy: boolean;
  onAccept: () => void;
  onRefuse: (reason: string) => void;
}) {
  const [refusing, setRefusing] = useState(false);
  const total = order.items.reduce((sum, i) => sum + i.qty * i.unitPrice, 0);
  return (
    <li className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-lg font-semibold">โต๊ะ {order.label}</h3>
        <span className="text-sm text-stone-500">รอมาแล้ว {waitedLabel(order.createdAt, now)}</span>
      </div>
      <ul className="space-y-1">
        {order.items.map((i) => (
          <li key={i.id} className="flex justify-between gap-3">
            <span>{i.qty} × {i.name}{i.note && <span className="block text-sm text-stone-500">{i.note}</span>}</span>
            <span className="tabular-nums text-stone-600">{thb(i.qty * i.unitPrice)}</span>
          </li>
        ))}
      </ul>
      {order.note && <p className="text-sm text-stone-600">หมายเหตุ: {order.note}</p>}
      {refusing ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">บอกลูกค้าว่าอะไร</p>
          <div className="flex flex-wrap gap-2">
            {REASONS.map((r) => <Button key={r} variant="secondary" disabled={busy} onClick={() => onRefuse(r)}>{r}</Button>)}
            <Button variant="ghost" onClick={() => setRefusing(false)}>ย้อนกลับ</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={busy} onClick={onAccept}>รับออร์เดอร์</Button>
          <Button variant="secondary" disabled={busy} onClick={() => setRefusing(true)}>ไม่รับ</Button>
          <span className="ml-auto font-semibold tabular-nums">{thb(total)}</span>
        </div>
      )}
    </li>
  );
}
