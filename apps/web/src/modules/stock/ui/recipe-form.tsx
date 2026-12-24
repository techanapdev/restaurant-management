"use client";
import { useState } from "react";
import { baht, foodCostPercent, recipeCost, toBaht } from "@rm/restaurant";
import { Button, ErrorNotice, Icon, Input, Select } from "@/components/ui";
import { thb } from "@/lib/format";
import type { Dish, Ingredient, RecipeBody } from "../schema";
import { parsed, typed } from "./amount";

interface Row { key: number; ingredientId: string; qty: string }

/** What one dish uses, with its cost as it is typed. */
export function RecipeForm({ dish, ingredients, busy, error, onSave }: {
  dish: Dish;
  ingredients: Ingredient[];
  busy: boolean;
  error: string | null;
  onSave: (body: RecipeBody) => void;
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    (dish.recipe.length > 0 ? dish.recipe : [{ ingredientId: "", qty: 0 }]).map((l, key) => ({ key, ingredientId: l.ingredientId, qty: l.qty ? String(l.qty) : "" })));
  const byId = new Map(ingredients.map((i) => [i.id, i]));
  const filled = rows.filter((r) => r.ingredientId || r.qty);
  const lines = filled.map((r) => ({ ingredientId: r.ingredientId, qty: parsed(r.qty) ?? 0 }));
  const ok = lines.every((l) => l.ingredientId && l.qty >= 0.001);
  const cost = ok ? recipeCost(lines.map((l) => ({ qty: l.qty, unitCost: byId.get(l.ingredientId)?.unitCost ?? null }))) : null;
  const percent = cost === null ? null : foodCostPercent(cost, baht(dish.price));
  const change = (key: number, part: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...part } : r)));

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ lines }); }}>
      <ul className="space-y-2">
        {rows.map((r, n) => (
          <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_6.5rem_2.75rem] items-center gap-2">
            <Select aria-label={`วัตถุดิบที่ ${n + 1}`} value={r.ingredientId} onChange={(e) => change(r.key, { ingredientId: e.target.value })}
              options={[{ value: "", label: "เลือกวัตถุดิบ" }, ...ingredients
                .filter((i) => i.id === r.ingredientId || (i.active && !rows.some((x) => x.ingredientId === i.id)))
                .map((i) => ({ value: i.id, label: `${i.name} (${i.unit})` }))]} />
            <Input inputMode="decimal" aria-label={`ปริมาณที่ ${n + 1}`} placeholder={byId.get(r.ingredientId)?.unit ?? "ปริมาณ"} className="text-right tabular-nums"
              value={r.qty} onChange={(e) => change(r.key, { qty: typed(e.target.value) })} />
            <Button variant="ghost" aria-label={`เอาวัตถุดิบที่ ${n + 1} ออก`} className="h-11 px-0" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>
              <Icon name="trash" size={18} />
            </Button>
          </li>
        ))}
      </ul>
      <Button variant="secondary" size="sm" disabled={rows.length >= 40 || rows.length >= ingredients.length}
        onClick={() => setRows([...rows, { key: Math.max(-1, ...rows.map((r) => r.key)) + 1, ingredientId: "", qty: "" }])}>
        <Icon name="plus" size={16} />เพิ่มวัตถุดิบ
      </Button>
      <p className="text-sm text-stone-600">
        {cost !== null ? <>ต้นทุนต่อจาน <span className="font-semibold tabular-nums text-stone-900">{thb(toBaht(cost))}</span>{percent !== null && ` คิดเป็น ${percent}% ของราคาขาย`}</>
          : "ต้นทุนต่อจานจะแสดงเมื่อทุกวัตถุดิบเคยรับเข้าพร้อมราคา"}
      </p>
      {error && <ErrorNotice message={error} />}
      <Button type="submit" loading={busy} disabled={!ok} className="w-full">{lines.length === 0 ? "บันทึกว่าไม่มีสูตร" : "บันทึกสูตร"}</Button>
    </form>
  );
}
