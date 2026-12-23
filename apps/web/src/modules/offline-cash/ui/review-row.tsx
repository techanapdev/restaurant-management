"use client";
import { useState } from "react";
import { Badge, Button, Field, Textarea } from "@/components/ui";
import { date, thb, time } from "@/lib/format";
import type { OfflinePaymentRow, ResolveBody, ReviewReason } from "../schema";

const REASON_TEXT: Record<ReviewReason, string> = {
  drawer_closed: "ลิ้นชักที่รับเงินปิดไปแล้ว",
  day_closed: "ปิดรอบวันไปแล้วหลังรับเงิน",
  table_missing: "ไม่มีโต๊ะหรือออร์เดอร์นี้ในระบบ",
  already_paid: "โต๊ะนี้ชำระแล้วจากที่อื่น อาจรับเงินซ้ำ",
  table_closed: "โต๊ะนี้ปิดไปแล้ว",
  partly_paid: "โต๊ะนี้ชำระบางส่วนไปแล้ว",
  split_bills: "โต๊ะนี้แยกบิลไว้",
  order_refused: "ระบบไม่รับบางออร์เดอร์ เช่น ของหมด",
  table_changed: "รายการในโต๊ะเปลี่ยนไป",
  total_differs: "ยอดไม่ตรงกับที่ระบบคิด",
  refused: "ระบบปิดบิลให้ไม่ได้",
};

/** One offline payment waiting for a manager: what happened, the difference, and what to do. */
export function ReviewRow({ row, canResolve, busy, onResolve }: {
  row: OfflinePaymentRow;
  canResolve: boolean;
  busy: boolean;
  onResolve: (body: ResolveBody) => void;
}) {
  const [handling, setHandling] = useState(false);
  const [note, setNote] = useState("");
  const diff = row.serverTotal === null ? 0 : Math.round((row.amount - row.serverTotal) * 100) / 100;
  return (
    <li className="space-y-3 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-medium">{row.label} <Badge tone="warn">รอตรวจ</Badge></p>
          <p className="text-sm text-stone-600">
            รับเงิน {date(row.takenAt)} {time(row.takenAt)} โดย {row.takenBy || "ไม่ทราบชื่อ"} · ส่งถึงระบบ {time(row.syncedAt)}{row.syncedBy ? ` โดย ${row.syncedBy}` : ""}
          </p>
        </div>
        <dl className="text-sm sm:text-right tabular-nums">
          <div>เงินสดที่รับ <span className="font-semibold">{thb(row.amount)}</span></div>
          {row.serverTotal !== null && <div>ระบบคิดได้ {thb(row.serverTotal)}</div>}
          {diff !== 0 && <div className="text-amber-800">{diff > 0 ? "รับเกิน" : "รับขาด"} {thb(Math.abs(diff))}</div>}
        </dl>
      </div>
      <ul className="list-disc pl-5 text-sm">
        {row.reasons.map((r) => <li key={r}>{REASON_TEXT[r]}</li>)}
        {row.problem && <li>{row.problem}</li>}
      </ul>
      <details className="text-sm">
        <summary className="min-h-11 cursor-pointer content-center">รายการที่คิดเงินบนเครื่อง ({row.lines.length})</summary>
        <ul>{row.lines.map((l, i) => <li key={l.itemId ?? i} className="flex justify-between"><span>{l.qty} × {l.name}</span><span className="tabular-nums">{thb(l.qty * l.unitPrice)}</span></li>)}</ul>
      </details>
      {!canResolve ? <p className="text-sm text-stone-600">ผู้จัดการสาขาเป็นคนตรวจรายการนี้</p> : handling ? (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); onResolve({ action: "handled", note }); }}>
          <Field label="จัดการเงินก้อนนี้อย่างไร" hint="เช่น คืนลูกค้าแล้ว หรือรับที่โต๊ะอื่นแล้ว ถ้าเงินยังอยู่ในลิ้นชักและไม่มีบิล ให้บันทึกเงินเข้าด้วย">
            <Textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" loading={busy} disabled={!note.trim()}>บันทึกว่าจัดการแล้ว</Button>
            <Button size="sm" variant="ghost" onClick={() => setHandling(false)}>กลับ</Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {row.canAccept && <Button size="sm" disabled={busy} onClick={() => onResolve({ action: "accept", shortfall: "owed" })}>รับเป็นยอดขาย {thb(row.amount)}</Button>}
          {row.canAccept && diff < 0 && (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => onResolve({ action: "accept", shortfall: "discount" })}>รับ และลดส่วนที่ขาดให้</Button>
          )}
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => setHandling(true)}>จัดการแล้ว ไม่เป็นยอดขาย</Button>
        </div>
      )}
    </li>
  );
}
