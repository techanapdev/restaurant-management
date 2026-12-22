"use client";
import { useState } from "react";
import { Button } from "@/components/ui";
import { thb } from "@/lib/format";
import type { BuffetPackage, BuffetPricesBody } from "../schema";
import { NumberField, toNumber, toText } from "./number-field";

const KEYS = ["priceAdult", "priceChild", "weekendPriceAdult", "weekendPriceChild"] as const;
const LABEL: Record<(typeof KEYS)[number], string> = {
  priceAdult: "ผู้ใหญ่", priceChild: "เด็ก", weekendPriceAdult: "ผู้ใหญ่ เสาร์-อาทิตย์", weekendPriceChild: "เด็ก เสาร์-อาทิตย์",
};

/** One branch's own prices for a package; empty fields show (and use) the brand's. */
export function BranchPricesForm({ pkg, current, onSave }: {
  pkg: BuffetPackage;
  current: BuffetPricesBody | undefined;
  onSave: (prices: BuffetPricesBody) => Promise<void>;
}) {
  const [text, setText] = useState(() => Object.fromEntries(KEYS.map((k) => [k, toText(current?.[k])])) as Record<(typeof KEYS)[number], string>);
  const [busy, setBusy] = useState(false);
  const brand: Record<(typeof KEYS)[number], number | null> = {
    priceAdult: pkg.priceAdult,
    priceChild: pkg.priceChild ?? pkg.priceAdult,
    weekendPriceAdult: pkg.weekendPriceAdult ?? pkg.priceAdult,
    weekendPriceChild: pkg.weekendPriceChild ?? pkg.priceChild ?? pkg.priceAdult,
  };
  const save = async (prices: BuffetPricesBody) => {
    setBusy(true);
    try {
      await onSave(prices);
    } finally {
      setBusy(false);
    }
  };
  const hasOverride = KEYS.some((k) => current?.[k] != null);

  return (
    <form className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[repeat(4,minmax(0,1fr))_auto]"
      onSubmit={(e) => {
        e.preventDefault();
        void save(Object.fromEntries(KEYS.map((k) => [k, toNumber(text[k])])) as BuffetPricesBody);
      }}>
      {KEYS.map((k) => (
        <NumberField key={k} label={LABEL[k]} value={text[k]} placeholder={`แบรนด์ ${thb(brand[k] ?? 0)}`}
          onChange={(v) => setText((t) => ({ ...t, [k]: v }))} />
      ))}
      <div className="col-span-2 flex gap-2 sm:col-span-1">
        <Button type="submit" disabled={busy}>บันทึก</Button>
        {hasOverride && (
          <Button variant="ghost" disabled={busy}
            onClick={() => void save({ priceAdult: null, priceChild: null, weekendPriceAdult: null, weekendPriceChild: null })}>
            ใช้ราคาแบรนด์
          </Button>
        )}
      </div>
    </form>
  );
}
