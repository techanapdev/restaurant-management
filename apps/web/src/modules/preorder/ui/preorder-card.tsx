import { useState } from "react";
import { waitedLabel } from "@rm/restaurant";
import { Badge, Button, LinkButton } from "@/components/ui";
import { thb } from "@/lib/format";
import { clock, dayLabel, MODE_LABEL } from "../constants";
import type { DecideBody, StaffPreorder } from "../schema";

/** The customer reads these. */
const REASONS = ["วันนี้คิวเต็มแล้ว", "บางเมนูหมดแล้ว", "อยู่นอกพื้นที่จัดส่ง", "ร้านปิดก่อนเวลา"];

const STATE = {
  waiting: { label: "รอร้านรับ", tone: "warn" },
  accepted: { label: "รับแล้ว รอเวลาทำ", tone: "info" },
  kitchen: { label: "ครัวกำลังทำ", tone: "neutral" },
  ready: { label: "อาหารเสร็จแล้ว", tone: "success" },
} as const;

/** One order ahead: when, for whom, what, and the next thing to do with it. */
export function PreorderCard({ order: o, now, busy, checkoutHref, onDecide }: {
  order: StaffPreorder;
  now: number;
  busy: boolean;
  /** Its bill, once it is in the kitchen. */
  checkoutHref: string;
  onDecide: (body: DecideBody) => void;
}) {
  const [refusing, setRefusing] = useState(false);
  const open = o.state === "waiting" || o.state === "accepted";
  return (
    <li className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-lg font-semibold">{MODE_LABEL[o.mode]} {dayLabel(o.wantedAt, now)} {clock(o.wantedAt)} น. <span className="font-normal text-stone-600">#{o.code}</span></h3>
        <Badge tone={STATE[o.state].tone}>{STATE[o.state].label}{o.state === "waiting" && ` ${waitedLabel(o.createdAt, now)}`}</Badge>
      </div>
      {(o.name || o.phone || o.address) && (
        <p className="text-sm text-stone-700">
          {o.name}{o.phone && <> · <a href={`tel:${o.phone}`} className="inline-flex min-h-11 items-center font-medium underline underline-offset-2">{o.phone}</a></>}
          {o.address && <span className="block whitespace-pre-line">{o.address}</span>}
        </p>
      )}
      <ul className="space-y-1">
        {o.items.map((i) => (
          <li key={i.id} className="flex justify-between gap-3">
            <span>{i.qty} × {i.name}{i.note && <span className="block text-sm text-stone-500">{i.note}</span>}</span>
            <span className="tabular-nums text-stone-600">{thb(i.qty * i.unitPrice)}</span>
          </li>
        ))}
        {o.deliveryFee > 0 && <li className="flex justify-between gap-3"><span>ค่าส่ง</span><span className="tabular-nums text-stone-600">{thb(o.deliveryFee)}</span></li>}
      </ul>
      {o.note && <p className="text-sm text-stone-600">หมายเหตุ: {o.note}</p>}
      {refusing ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">บอกลูกค้าว่าอะไร</p>
          <div className="flex flex-wrap gap-2">
            {REASONS.map((r) => <Button key={r} variant="secondary" disabled={busy} onClick={() => onDecide({ action: "refuse", reason: r })}>{r}</Button>)}
            <Button variant="ghost" onClick={() => setRefusing(false)}>ย้อนกลับ</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {o.state === "waiting" && <Button disabled={busy} onClick={() => onDecide({ action: "accept" })}>รับออร์เดอร์</Button>}
          {o.state === "accepted" && <Button disabled={busy} onClick={() => onDecide({ action: "kitchen" })}>ส่งเข้าครัวเลย</Button>}
          {open && <Button variant="secondary" disabled={busy} onClick={() => setRefusing(true)}>{o.state === "waiting" ? "ไม่รับ" : "ยกเลิก"}</Button>}
          {!open && <LinkButton href={checkoutHref} variant="secondary">เปิดบิล</LinkButton>}
          <span className="ml-auto text-lg font-semibold tabular-nums">{thb(o.total)}</span>
        </div>
      )}
    </li>
  );
}
