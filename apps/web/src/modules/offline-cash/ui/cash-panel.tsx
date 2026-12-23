"use client";
import { useState } from "react";
import { baht, cashSuggestions, changeDue, formatTHB, type BillPolicy, type BillTotals, type OfflineTable } from "@rm/restaurant";
import { Button, Field, Input } from "@/components/ui";

/** One table's bill computed on this device, and the cash for it. */
export function CashPanel({ table, totals, policy, busy, onTake }: {
  table: OfflineTable;
  totals: BillTotals;
  policy: BillPolicy;
  busy: boolean;
  onTake: (tendered: number) => void;
}) {
  const [text, setText] = useState("");
  const tendered = text === "" ? totals.total : baht(Number(text));
  const enough = Number.isSafeInteger(tendered) && tendered >= totals.total;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (enough) onTake(tendered); }}>
      <header>
        <h2 className="text-lg font-semibold">{table.atTable ? `โต๊ะ ${table.label}` : table.label}</h2>
        <p className="text-3xl font-bold tabular-nums">{formatTHB(totals.total)}</p>
      </header>
      <ul className="max-h-[40dvh] divide-y divide-stone-100 overflow-y-auto border-y border-stone-200 text-sm">
        {table.lines.map((l, i) => (
          <li key={l.itemId ?? i} className="flex justify-between gap-3 py-1.5">
            <span>{l.qty} × {l.name}</span><span className="tabular-nums">{formatTHB(l.amount)}</span>
          </li>
        ))}
      </ul>
      <dl className="space-y-1 text-sm">
        <Row label="รวม" value={formatTHB(totals.subtotal)} />
        {totals.discount > 0 && <Row label="ส่วนลด" value={`-${formatTHB(totals.discount)}`} />}
        {totals.serviceCharge > 0 && <Row label="ค่าบริการ" value={formatTHB(totals.serviceCharge)} />}
        {totals.vat > 0 && <Row label={policy.vatMode === "inclusive" ? "VAT (รวมในราคาแล้ว)" : "VAT"} value={formatTHB(totals.vat)} />}
      </dl>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          {cashSuggestions(totals.total).map((s) => (
            <Button key={s} size="sm" variant="secondary" aria-pressed={tendered === s}
              className={tendered === s ? "border-stone-900! bg-stone-900! text-white!" : undefined} onClick={() => setText(String(s / 100))}>
              {formatTHB(s)}
            </Button>
          ))}
        </div>
        <Field label="รับเงินมา">
          <Input inputMode="decimal" value={text} placeholder={(totals.total / 100).toFixed(2)}
            onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, ""))} />
        </Field>
        <p className="text-lg" aria-live="polite">
          {enough ? <>เงินทอน <span className="font-semibold tabular-nums">{formatTHB(changeDue(tendered, totals.total))}</span></>
            : <span className="text-red-700">เงินที่รับยังไม่พอ</span>}
        </p>
      </div>
      <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!enough}>รับเงินสด {formatTHB(totals.total)}</Button>
      <p className="text-sm text-stone-600">พร้อมเพย์ บัตร คูปอง แต้ม แยกบิล ยกเลิกรายการ และใบกำกับภาษี ใช้ได้เมื่อมีเน็ต</p>
    </form>
  );
}

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="flex justify-between"><dt>{label}</dt><dd className="tabular-nums">{value}</dd></div>
);
