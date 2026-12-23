import { useState } from "react";
import { orderRef, withoutLines, type SyncOrder } from "@rm/restaurant";
import { Badge, Button, ErrorNotice } from "@/components/ui";
import { time } from "@/lib/format";
import type { RejectedOrder } from "../lib/idb-queue-store";

export interface RejectedOrderCardProps {
  order: RejectedOrder;
  /** "โต๊ะ A1", "กลับบ้าน"… */
  where: string;
  soldOut: ReadonlySet<string>;
  busy: boolean;
  onResend: (order: SyncOrder) => void;
  onDiscard: () => void;
}

/** One refused order: why, what is in it, and taking dishes out before sending it again. */
export function RejectedOrderCard({ order: { entry, reason }, where, soldOut, busy, onResend, onDiscard }: RejectedOrderCardProps) {
  // What staff ticked themselves; until then sold-out dishes are the ones to leave out.
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null);
  const out = chosen ?? new Set(entry.items.filter((i) => i.menu_item_id && soldOut.has(i.menu_item_id)).map((i) => i.id));
  const fixed = withoutLines(entry, out);

  const toggle = (id: string) => {
    const next = new Set(out);
    if (!next.delete(id)) next.add(id);
    setChosen(next);
  };

  return (
    <section className="space-y-3 py-4 first:pt-0">
      <h3 className="font-semibold">
        {where} · #{orderRef(entry.order.id)} <span className="font-normal text-stone-600">{time(entry.order.client_created_at)} น.</span>
      </h3>
      <ErrorNotice message={reason} />
      <ul className="divide-y divide-stone-200 border-y border-stone-200">
        {entry.items.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-3 py-2">
            <span className={out.has(i.id) ? "text-stone-600 line-through" : "text-stone-900"}>
              {i.qty} × {i.name}{i.note && ` (${i.note})`}
              {i.menu_item_id && soldOut.has(i.menu_item_id) && <Badge tone="danger" className="ml-2">หมด</Badge>}
            </span>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => toggle(i.id)} aria-label={`${out.has(i.id) ? "ใส่คืน" : "เอาออก"} ${i.name}`}>
              {out.has(i.id) ? "ใส่คืน" : "เอาออก"}
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={busy} onClick={onDiscard}>ทิ้งออร์เดอร์</Button>
        <Button disabled={busy || !fixed} onClick={() => fixed && onResend(fixed)}>
          {out.size > 0 ? "ส่งรายการที่เหลือ" : "ส่งอีกครั้ง"}
        </Button>
      </div>
    </section>
  );
}
