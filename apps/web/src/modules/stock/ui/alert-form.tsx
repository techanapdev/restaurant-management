"use client";
import { useState } from "react";
import { Button, ErrorNotice, Field, Input } from "@/components/ui";
import type { StockItem } from "../schema";
import { parsed, typed } from "./amount";

export function AlertForm({ item, busy, error, onSave }: { item: StockItem; busy: boolean; error: string | null; onSave: (lowAt: number | null) => void }) {
  const [text, setText] = useState(item.lowAt === null ? "" : String(item.lowAt));
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSave(parsed(text)); }}>
      <Field label={`เตือนเมื่อเหลือไม่เกิน (${item.unit})`} hint="เว้นว่าง = ไม่เตือน ระบบแจ้งเจ้าของและผู้จัดการสาขาที่กระดิ่ง">
        <Input inputMode="decimal" autoFocus className="text-lg tabular-nums" value={text} onChange={(e) => setText(typed(e.target.value))} autoComplete="off" />
      </Field>
      {error && <ErrorNotice message={error} />}
      <Button type="submit" loading={busy} className="w-full">บันทึก</Button>
    </form>
  );
}
