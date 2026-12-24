"use client";
import { useState } from "react";
import { deliveryAppName } from "@rm/restaurant";
import { Button, EmptyState, ErrorNotice, Field, Input, Panel } from "@/components/ui";
import { num, thb } from "@/lib/format";
import { getReport } from "./api-client";
import type { DeliveryAppSales, DeliveryReportQuery } from "./schema";

/** Paid orders per app over some days, to check what each app pays out. */
export function DeliveryReportPanel({ branchId, today, initial }: {
  branchId: string;
  today: string;
  initial: { query: DeliveryReportQuery; rows: DeliveryAppSales[] };
}) {
  const [query, setQuery] = useState(initial.query);
  const [rows, setRows] = useState(initial.rows);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = query.from !== "" && query.to !== "" && query.from <= query.to;

  async function load() {
    setBusy(true);
    setError(null);
    try {
      setRows(await getReport(branchId, query));
    } catch (err) {
      setError(err instanceof Error ? err.message : "โหลดยอดไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="ยอดตามแอป" description="นับบิลที่บันทึกรับเงินแล้ว ค่า GP คิดจากอัตราที่ตั้งไว้ตอนนี้ ยอดโอนจริงดูที่ตรวจยอดโอนจากแอป">
      <form className="mb-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (ok) void load(); }}>
        <Field label="ตั้งแต่"><Input type="date" max={today} value={query.from} onChange={(e) => setQuery({ ...query, from: e.target.value })} /></Field>
        <Field label="ถึง"><Input type="date" max={today} value={query.to} onChange={(e) => setQuery({ ...query, to: e.target.value })} /></Field>
        <Button type="submit" variant="secondary" className="h-11" loading={busy} disabled={!ok}>ดูยอด</Button>
      </form>
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      {!error && rows.length === 0 && <EmptyState icon="receipt" title="ช่วงนี้ยังไม่มีออร์เดอร์จากแอป" />}
      {rows.length > 0 && (
        <ul className="divide-y divide-stone-100" aria-busy={busy}>
          {rows.map((r) => (
            <li key={r.app} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div>
                <p className="font-medium text-stone-900">{deliveryAppName(r.app)}</p>
                <p className="text-sm text-stone-600">{num(r.orders)} ออร์เดอร์ · ขาย {thb(r.sales)} · GP {num(r.rate)}% {thb(r.fee)}</p>
              </div>
              <p className="text-sm text-stone-600 sm:text-right">ควรได้รับประมาณ <span className="font-semibold tabular-nums text-stone-900">{thb(r.net)}</span></p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
