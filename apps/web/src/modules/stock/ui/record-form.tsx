"use client";
import { useState } from "react";
import { Button, ErrorNotice, Field, Input } from "@/components/ui";
import { useIdempotencyKey } from "@/hooks/use-idempotency-key";
import { thb } from "@/lib/format";
import type { RecordKind, RecordStockBody, StockItem } from "../schema";
import { amount, parsed, typed } from "./amount";

const TEXT: Record<RecordKind, { qty: string; note: string; save: string }> = {
  receive: { qty: "จำนวนที่รับ", note: "เช่น ร้านที่ซื้อ เลขใบเสร็จ", save: "บันทึกรับของ" },
  waste: { qty: "จำนวนที่ทิ้ง", note: "เช่น หมดอายุ ทำตก", save: "บันทึกของเสีย" },
  count: { qty: "นับได้จริง", note: "", save: "บันทึกยอดที่นับ" },
};

/** One delivery, waste or count of one ingredient. */
export function RecordForm({ item, kind, busy, error, onSave }: {
  item: StockItem;
  kind: RecordKind;
  busy: boolean;
  error: string | null;
  onSave: (body: RecordStockBody) => void;
}) {
  const { keyFor } = useIdempotencyKey();
  const [qtyText, setQty] = useState("");
  const [costText, setCost] = useState("");
  const [note, setNote] = useState("");
  const qty = parsed(qtyText);
  const cost = kind === "receive" ? parsed(costText) : null;
  const ok = qty !== null && (kind === "count" ? qty >= 0 : qty >= 0.001);
  const after = qty === null ? null : kind === "count" ? qty : (item.onHand ?? 0) + (kind === "receive" ? qty : -qty);
  const body = { kind, qty: qty ?? 0, cost, note: note.trim() || null };

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ ...body, id: keyFor(JSON.stringify(body)) }); }}>
      <Field label={`${TEXT[kind].qty} (${item.unit})`}
        hint={after !== null && ok ? (kind === "count" && item.onHand !== null
          ? `ในระบบมี ${amount(item.onHand)} ต่างกัน ${amount(after - item.onHand)}` : `จะเหลือ ${amount(after)} ${item.unit}`) : undefined}>
        <Input inputMode="decimal" autoFocus required className="text-lg tabular-nums" value={qtyText} onChange={(e) => setQty(typed(e.target.value))} autoComplete="off" />
      </Field>
      {kind === "receive" && (
        <Field label="ราคารวมที่จ่าย (บาท)" hint={ok && cost !== null ? `${thb(cost / qty)} ต่อ${item.unit} ใช้คิดต้นทุนจาน` : "ไม่บังคับ ใส่แล้วระบบคิดต้นทุนต่อจานให้"}>
          <Input inputMode="decimal" className="tabular-nums" value={costText} onChange={(e) => setCost(typed(e.target.value))} autoComplete="off" />
        </Field>
      )}
      <Field label="หมายเหตุ (ไม่บังคับ)"><Input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={TEXT[kind].note} autoComplete="off" /></Field>
      {error && <ErrorNotice message={error} />}
      <Button type="submit" size="lg" loading={busy} disabled={!ok} className="w-full">{TEXT[kind].save}</Button>
    </form>
  );
}
