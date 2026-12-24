"use client";
import { useState } from "react";
import { Badge, Button, EmptyState, Icon } from "@/components/ui";
import { thb, weekdayDate } from "@/lib/format";
import type { DayClose } from "../schema";

export const businessDate = (d: string) => weekdayDate(d, { year: true });

export function DifferenceBadge({ value }: { value: number | null }) {
  if (value === null) return <Badge>ไม่ได้ใช้ลิ้นชัก</Badge>;
  const v = Number(value);
  if (v === 0) return <Badge tone="success">เงินตรง</Badge>;
  return <Badge tone={v < 0 ? "danger" : "warn"}>{v < 0 ? "ขาด" : "เกิน"} {thb(Math.abs(v))}</Badge>;
}

/** Closes shown before "ดูทั้งหมด": a week, so today's bills below stay within reach. */
const SHOWN = 7;

/** Past closes: date, money taken, cash difference. Tap a row for details. */
export function CloseHistory({ closes, onOpen }: { closes: DayClose[]; onOpen: (c: DayClose) => void }) {
  const [all, setAll] = useState(false);
  if (closes.length === 0) {
    return <EmptyState icon="clock" title="ยังไม่มีการปิดรอบ">ปิดรอบวันแรกแล้วจะเห็นย้อนหลังที่นี่</EmptyState>;
  }
  return (
    <>
      <ul className="-mx-2 divide-y divide-stone-100">
        {(all ? closes : closes.slice(0, SHOWN)).map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => onOpen(c)}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left hover:bg-stone-50 pointer-coarse:py-3.5">
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-stone-800">{businessDate(c.businessDate)}</span>
                <span className="block text-xs text-stone-500">{c.billsCount} บิล{c.closedBy ? ` · ปิดโดย ${c.closedBy}` : ""}</span>
              </span>
              <span className="font-semibold tabular-nums">{thb(c.paymentsTotal)}</span>
              <DifferenceBadge value={c.cashDifference} />
              <Icon name="chevron-right" size={16} className="text-stone-400" />
            </button>
          </li>
        ))}
      </ul>
      {!all && closes.length > SHOWN && (
        <div className="mt-3 text-center"><Button size="sm" variant="ghost" onClick={() => setAll(true)}>ดูทั้งหมด {closes.length} วัน</Button></div>
      )}
    </>
  );
}
