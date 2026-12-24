"use client";
import { useMemo, useState } from "react";
import { toCsv } from "@rm/platform/csv";
import { accountingDays, accountingTotals, billSheet, dailySheet, toBaht } from "@rm/restaurant";
import { Button, Card, EmptyState, ErrorNotice, Field, Input, Stat, StatRow } from "@/components/ui";
import { cn } from "@/lib/cn";
import { num, thb } from "@/lib/format";
import { getMonth } from "./api-client";
import type { AccountingRow } from "./schema";

const dayName = (d: string) => new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
const NUM = "px-3 py-2.5 text-right tabular-nums";

function download(name: string, sheet: ReturnType<typeof dailySheet>) {
  const url = URL.createObjectURL(new Blob([toCsv(sheet)], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

/** One month's sales for the accountant: a summary per day, and two files. */
export function AccountingScreen({ branchId, branchCode, thisMonth, initial }: {
  branchId: string;
  branchCode: string;
  thisMonth: string;
  initial: { month: string; rows: AccountingRow[] };
}) {
  const [{ month, rows }, setLoaded] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = useMemo(() => accountingTotals(rows), [rows]);
  const days = useMemo(() => accountingDays(rows), [rows]);

  async function load(next: string) {
    if (!next) return;
    setBusy(true);
    setError(null);
    try {
      setLoaded({ month: next, rows: await getMonth(branchId, next) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "โหลดยอดไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5" aria-busy={busy}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Field label="เดือน"><Input type="month" max={thisMonth} value={month} disabled={busy} onChange={(e) => void load(e.target.value)} /></Field>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={busy || rows.length === 0} onClick={() => download(`sales-daily-${branchCode}-${month}.csv`, dailySheet(rows))}>ดาวน์โหลดสรุปรายวัน</Button>
          <Button variant="secondary" disabled={busy || rows.length === 0} onClick={() => download(`sales-bills-${branchCode}-${month}.csv`, billSheet(rows))}>ดาวน์โหลดรายบิล</Button>
        </div>
      </div>
      {error && <ErrorNotice message={error} />}
      <StatRow>
        <Stat label="รวมทั้งสิ้น" value={thb(toBaht(total.total))} hint={`${num(total.bills)} บิล${total.creditNotes ? ` · ใบลดหนี้ ${num(total.creditNotes)}` : ""}`} />
        <Stat label="มูลค่าก่อน VAT" value={thb(toBaht(total.net))} />
        <Stat label="VAT" value={thb(toBaht(total.vat))} />
      </StatRow>
      <Card className="overflow-x-auto">
        {days.length === 0 ? <EmptyState icon="receipt" title="เดือนนี้ยังไม่มีบิลที่จ่ายแล้ว" /> : (
          <table className="w-full min-w-xl text-sm">
            <thead><tr className="border-b border-stone-200 text-stone-600">
              <th scope="col" className="px-5 py-2.5 text-left font-medium">วันที่</th>
              {["บิล", "ก่อน VAT", "VAT", "รวม"].map((h) => <th key={h} scope="col" className={cn(NUM, "font-medium last:pr-5")}>{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-stone-100">
              {days.map((d) => (
                <tr key={d.date}>
                  <th scope="row" className="px-5 py-2.5 text-left font-normal">{dayName(d.date)}</th>
                  <td className={NUM}>{num(d.bills)}</td>
                  <td className={NUM}>{thb(toBaht(d.net))}</td>
                  <td className={NUM}>{thb(toBaht(d.vat))}</td>
                  <td className={cn(NUM, "pr-5 font-medium text-stone-900")}>{thb(toBaht(d.total))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <p className="text-sm text-stone-600">
        ไฟล์ CSV เปิดได้ใน Excel บิลที่ยกเลิกแล้วไม่รวมอยู่ ใบลดหนี้เป็นยอดติดลบ ส่งให้สำนักงานบัญชี หรือคัดลอกลงแบบฟอร์มนำเข้าของโปรแกรมบัญชีที่ร้านใช้
      </p>
    </div>
  );
}
