"use client";
import { useState } from "react";
import { Badge, Button, EmptyState, Field, Input, Panel } from "@/components/ui";
import { thb, time } from "@/lib/format";
import { parseBaht } from "../hooks/use-cash-count";
import type { OpenDrawer } from "../schema";

/** The cash drawer: open it with a float, or see what should be in it and record pay-ins / pay-outs. */
export function DrawerPanel({ drawer, expected, canClose, busy, onOpen, onMovement }: {
  drawer: OpenDrawer | null;
  /** Expected cash in baht (computed by the screen), or null with no drawer. */
  expected: number | null;
  canClose: boolean;
  busy: boolean;
  onOpen: (openingFloat: number) => void;
  onMovement: (kind: "pay_in" | "pay_out") => void;
}) {
  const [float, setFloat] = useState("");
  const floatSatang = parseBaht(float);

  if (!drawer) {
    return (
      <Panel title="ลิ้นชักเงินสด">
        <EmptyState icon="receipt" title="ยังไม่ได้เปิดลิ้นชัก"
          action={canClose ? (
            <form className="flex flex-wrap items-end justify-center gap-2"
              onSubmit={(e) => { e.preventDefault(); if (floatSatang !== null) onOpen(floatSatang / 100); }}>
              <Field label="เงินทอนตั้งต้น (บาท)" className="w-44 text-left">
                <Input inputMode="decimal" placeholder="0.00" value={float} onChange={(e) => setFloat(e.target.value)} />
              </Field>
              <Button type="submit" loading={busy} disabled={floatSatang === null}>เปิดลิ้นชัก</Button>
            </form>
          ) : undefined}>
          {canClose ? "ใส่เงินทอนที่มีในลิ้นชักตอนเริ่มวัน" : "ผู้จัดการสาขาเป็นคนเปิดลิ้นชัก"}
        </EmptyState>
      </Panel>
    );
  }

  const rows: Array<[string, number, "plus" | "minus" | null]> = [
    ["เงินทอนตั้งต้น", drawer.openingFloat, null],
    ["เงินสดจากการขาย", drawer.cashSales, "plus"],
    ...(drawer.cashRefunds > 0 ? [["คืนเงินสด", drawer.cashRefunds, "minus"] as [string, number, "minus"]] : []),
    ["นำเงินเข้า", drawer.payIns, "plus"],
    ["นำเงินออก", drawer.payOuts, "minus"],
  ];

  return (
    <Panel title="ลิ้นชักเงินสด"
      description={`เปิดเมื่อ ${time(drawer.openedAt)} น.${drawer.openedBy ? ` โดย ${drawer.openedBy}` : ""}`}
      action={<Badge tone="success" dot>เปิดอยู่</Badge>}>
      <dl className="divide-y divide-stone-100 text-sm">
        {rows.map(([label, amount, sign]) => (
          <div key={label} className="flex items-center justify-between py-2">
            <dt className="text-stone-500">{label}</dt>
            <dd className="tabular-nums">{sign === "minus" ? "−" : sign === "plus" ? "+" : ""}{thb(amount)}</dd>
          </div>
        ))}
        <div className="flex items-center justify-between py-2.5">
          <dt className="font-medium text-stone-800">เงินสดที่ควรมี</dt>
          <dd className="text-lg font-semibold tabular-nums">{expected === null ? "-" : thb(expected)}</dd>
        </div>
      </dl>

      {canClose && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => onMovement("pay_in")}>นำเงินเข้า</Button>
          <Button variant="secondary" disabled={busy} onClick={() => onMovement("pay_out")}>นำเงินออก</Button>
        </div>
      )}

      {drawer.movements.length > 0 && (
        <ul className="mt-4 divide-y divide-stone-100 border-t border-stone-100 text-sm">
          {drawer.movements.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-stone-800">{m.reason}</p>
                <p className="text-xs text-stone-400">{time(m.createdAt)} น.{m.createdBy ? ` · ${m.createdBy}` : ""}</p>
              </div>
              <span className={m.kind === "pay_in" ? "tabular-nums text-emerald-700" : "tabular-nums text-red-700"}>
                {m.kind === "pay_in" ? "+" : "−"}{thb(m.amount)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
