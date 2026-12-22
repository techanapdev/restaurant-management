"use client";
import { useState } from "react";
import { Button } from "@/components/ui";
import { thb } from "@/lib/format";

/** Buffet: staff weigh leftover food and the charge goes on the bill (per started 100 g). */
export function LeftoverStrip({ feePer100g, grams, disabled, onSave }: {
  feePer100g: number;
  grams: number;
  disabled: boolean;
  onSave: (grams: number) => void;
}) {
  const [value, setValue] = useState(grams ? String(grams) : "");
  const g = Number(value) || 0;
  const charge = Math.ceil(g / 100) * feePer100g;
  return (
    <form
      className="flex flex-wrap items-end gap-3 rounded-lg bg-white p-3 ring-1 ring-stone-200"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(g);
      }}
    >
      <label className="text-sm text-stone-600">อาหารเหลือ (กรัม)
        <input inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 6))}
          className="mt-1 block h-10 w-32 rounded-lg border border-stone-300 px-3 text-right tabular-nums pointer-coarse:h-12" />
      </label>
      <p className="pb-2 text-sm text-stone-600">
        {thb(feePer100g)} ต่อ 100 กรัม{g > 0 && <> · คิด <span className="font-medium tabular-nums">{thb(charge)}</span></>}
      </p>
      <Button type="submit" variant="secondary" disabled={disabled || g === grams}>
        {g === 0 && grams > 0 ? "ไม่คิดค่าอาหารเหลือ" : "ใส่ในบิล"}
      </Button>
    </form>
  );
}
