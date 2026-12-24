"use client";
import { useState } from "react";
import { Button, ErrorNotice, Field, Input } from "@/components/ui";
import type { Ingredient, IngredientBody } from "../schema";

const UNITS = ["กรัม", "มล.", "ฟอง", "ชิ้น", "ขวด", "ถุง"];

export function IngredientForm({ initial, busy, error, onSave }: {
  initial: Ingredient | null;
  busy: boolean;
  error: string | null;
  onSave: (body: IngredientBody) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [unit, setUnit] = useState(initial?.unit ?? "");
  const [active, setActive] = useState(initial?.active ?? true);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSave({ name, unit, active }); }}>
      <Field label="ชื่อวัตถุดิบ"><Input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น ไข่ไก่" autoComplete="off" /></Field>
      <Field label="หน่วย" hint="ใช้หน่วยเดียวกันทั้งสูตร รับของ และนับของ เปลี่ยนภายหลังไม่ได้เมื่อเริ่มใช้แล้ว">
        <Input required maxLength={20} value={unit} onChange={(e) => setUnit(e.target.value)} list="stock-units" placeholder="เช่น กรัม" autoComplete="off" />
      </Field>
      <datalist id="stock-units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
      {initial && (
        <label className="flex min-h-11 items-center gap-3 text-sm text-stone-800">
          <input type="checkbox" className="size-5 shrink-0 accent-brand-700" checked={active} onChange={(e) => setActive(e.target.checked)} />
          ยังใช้อยู่ <span className="text-stone-500">(ปิดแล้วจะไม่ตัดสต็อกและไม่แสดงในสาขา)</span>
        </label>
      )}
      {error && <ErrorNotice message={error} />}
      <Button type="submit" loading={busy} className="w-full">บันทึก</Button>
    </form>
  );
}
