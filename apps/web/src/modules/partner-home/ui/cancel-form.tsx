"use client";
import { useState } from "react";
import { Button, ErrorNotice, Field, Textarea } from "@/components/ui";
import { date, thb } from "@/lib/format";
import type { Receipt } from "../schema";

export function CancelForm({ receipt: r, busy, error, onSubmit, onClose }: { receipt: Receipt; busy: boolean; error: string | null; onSubmit: (reason: string) => void; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const ready = reason.trim().length >= 3;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ready) onSubmit(reason.trim()); }}>
      <p className="text-sm text-stone-600">
        {thb(r.amount)} จาก {r.shopName} จะไม่นับในยอดรวม และถ้ายังดูแลร้านนี้อยู่ รอบ {date(r.dueOn)} จะกลับมาครบกำหนด รายการยังอยู่ในประวัติพร้อมเหตุผล
      </p>
      <Field label="เหตุผลที่ยกเลิก"><Textarea rows={2} maxLength={200} value={reason} required placeholder="เช่น บันทึกผิดร้าน" onChange={(e) => setReason(e.target.value)} /></Field>
      {error && <ErrorNotice message={error} />}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" disabled={busy} onClick={onClose}>ไม่ยกเลิก</Button>
        <Button type="submit" variant="danger" loading={busy} disabled={!ready}>ยกเลิกรายการ</Button>
      </div>
    </form>
  );
}
