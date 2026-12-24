"use client";
import { useMemo, useState } from "react";
import { dishProfit, profitTotals, sortDishes, toBaht, type DishOrder } from "@rm/restaurant";
import { Badge, Button, EmptyState, ErrorNotice, Field, Input, Panel, Select, Stat, StatRow } from "@/components/ui";
import { cn } from "@/lib/cn";
import { downloadCsv } from "@/lib/download-csv";
import { num, thb } from "@/lib/format";
import { getMenuProfit } from "./api-client";
import type { DaysQuery, DishSales } from "./schema";

const ORDERS: Array<{ value: DishOrder; label: string }> = [
  { value: "profit", label: "กำไรมากก่อน" }, { value: "margin", label: "อัตรากำไรสูงก่อน" },
  { value: "sales", label: "ยอดขายมากก่อน" }, { value: "qty", label: "ขายได้มากก่อน" },
];
const NUM = "px-3 py-2.5 text-right tabular-nums";

/** What each dish brought in over some days, less what its recipe costs. */
export function ProfitPanel({ branchId, branchCode, today, initial }: {
  branchId: string;
  branchCode: string;
  today: string;
  initial: { query: DaysQuery; rows: DishSales[] };
}) {
  const [query, setQuery] = useState(initial.query);
  const [loaded, setLoaded] = useState(initial);
  const [by, setBy] = useState<DishOrder>("profit");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dishes = useMemo(() => sortDishes(loaded.rows.map(dishProfit), by), [loaded, by]);
  const total = useMemo(() => profitTotals(dishes), [dishes]);
  const ok = query.from !== "" && query.to !== "" && query.from <= query.to;

  async function load() {
    setBusy(true);
    setError(null);
    try {
      setLoaded({ query, rows: await getMenuProfit(branchId, query) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "โหลดรายงานไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  const save = () => downloadCsv(`menu-profit-${branchCode}-${loaded.query.from}-${loaded.query.to}.csv`, [
    ["เมนู", "หมวด", "จำนวน", "ยอดขายก่อน VAT", "ต้นทุน", "กำไร", "กำไร %"],
    ...dishes.map((d) => [d.name, d.category, d.qty, toBaht(d.sales), d.cost === null ? null : toBaht(d.cost), d.profit === null ? null : toBaht(d.profit), d.margin]),
  ]);

  return (
    <Panel title="กำไรต่อเมนู" description="ยอดขายจากบิลที่จ่ายแล้ว หักส่วนลดและ VAT ลบด้วยต้นทุนตามสูตร">
      <form className="mb-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (ok) void load(); }}>
        <Field label="ตั้งแต่"><Input type="date" max={today} value={query.from} onChange={(e) => setQuery({ ...query, from: e.target.value })} /></Field>
        <Field label="ถึง"><Input type="date" max={today} value={query.to} onChange={(e) => setQuery({ ...query, to: e.target.value })} /></Field>
        <Button type="submit" variant="secondary" className="h-11" loading={busy} disabled={!ok}>ดูรายงาน</Button>
      </form>
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      {dishes.length === 0 ? <EmptyState icon="receipt" title="ช่วงนี้ยังไม่มีเมนูที่ขายได้" /> : (
        <div className="space-y-4" aria-busy={busy}>
          <StatRow>
            <Stat label="ยอดขายก่อน VAT" value={thb(toBaht(total.sales))} hint={`${num(dishes.length)} เมนู`} />
            <Stat label="ต้นทุนตามสูตร" value={thb(toBaht(total.cost))} />
            <Stat label="กำไร" value={thb(toBaht(total.profit))} hint={total.margin === null ? undefined : `${num(total.margin)}% ของยอดขายเมนูที่รู้ต้นทุน`} />
            <Stat label="ยังไม่รู้ต้นทุน" value={`${num(total.unknown)} เมนู`} tone={total.unknown > 0 ? "warn" : "default"} hint={total.unknown > 0 ? "ไม่รวมในกำไร" : undefined} />
          </StatRow>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Field label="เรียงตาม"><Select value={by} onChange={(e) => setBy(e.target.value as DishOrder)} options={ORDERS} /></Field>
            <Button variant="secondary" className="h-11" onClick={save}>ดาวน์โหลด CSV</Button>
          </div>
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-2xl text-sm">
              <thead><tr className="border-b border-stone-200 text-stone-600">
                <th scope="col" className="px-5 py-2.5 text-left font-medium">เมนู</th>
                {["ขายได้", "ยอดขาย", "ต้นทุน", "กำไร", "กำไร %"].map((h) => <th key={h} scope="col" className={cn(NUM, "font-medium last:pr-5")}>{h}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-stone-100">
                {dishes.map((d) => (
                  <tr key={d.id ?? d.name}>
                    <th scope="row" className="px-5 py-2.5 text-left font-normal text-stone-900">
                      {d.name}
                      {d.category && <span className="block text-xs text-stone-500">{d.category}</span>}
                    </th>
                    <td className={NUM}>{num(d.qty)}</td>
                    <td className={NUM}>{thb(toBaht(d.sales))}</td>
                    {d.cost === null || d.profit === null ? (
                      <td colSpan={3} className="py-2.5 pl-3 pr-5 text-right"><Badge tone="warn">{d.recipe ? "วัตถุดิบบางตัวยังไม่มีราคา" : "ยังไม่มีสูตร"}</Badge></td>
                    ) : (
                      <>
                        <td className={NUM}>{thb(toBaht(d.cost))}</td>
                        <td className={cn(NUM, "font-medium", d.profit < 0 ? "text-red-700" : "text-stone-900")}>{thb(toBaht(d.profit))}</td>
                        <td className={cn(NUM, "pr-5")}>{d.margin === null ? "-" : `${num(d.margin)}%`}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-stone-600">ต้นทุนใช้สูตรตอนนี้กับราคาซื้อครั้งล่าสุด ยังไม่รวมตัวเลือกเสริม ค่าแรง ค่าเช่า และค่า GP ของแอป จานในบุฟเฟต์ไม่รวมอยู่</p>
        </div>
      )}
    </Panel>
  );
}
