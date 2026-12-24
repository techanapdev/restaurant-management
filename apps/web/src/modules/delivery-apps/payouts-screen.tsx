"use client";
import { useMemo, useState } from "react";
import {
  baht, checkPayouts, checkSheet, deliveryAppName, flowAccountSales, payoutExpenses, payoutTotals, peakSales, sum, toBaht,
  type AppLine, type DeliveryApp, type DeliveryRates, type KeyedOrder,
} from "@rm/restaurant";
import { Button, EmptyState, ErrorNotice, Field, Input, Panel, Stat, StatRow, useConfirm, useToast } from "@/components/ui";
import { downloadCsv } from "@/lib/download-csv";
import { num, thb } from "@/lib/format";
import { deleteStatement, getPayouts, importStatement, saveReceived } from "./api-client";
import type { DeliveryReportQuery, PayoutData, Statement, StatementBody } from "./schema";
import { CheckList } from "./ui/check-list";
import { ImportPanel } from "./ui/import-panel";
import { StatementList } from "./ui/statement-list";

const daysBetween = (q: DeliveryReportQuery) => (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000;

/** What the apps say they paid, against the orders staff keyed in. */
export function PayoutsScreen({ branchId, branchCode, today, canEdit, hasVat, rates, lastColumns, initial }: {
  branchId: string;
  branchCode: string;
  today: string;
  canEdit: boolean;
  hasVat: boolean;
  rates: DeliveryRates;
  lastColumns: Partial<Record<DeliveryApp, Statement["columns"]>>;
  initial: { query: DeliveryReportQuery; data: PayoutData };
}) {
  const confirm = useConfirm();
  const toast = useToast();
  const [query, setQuery] = useState(initial.query);
  const [{ period, data }, setLoaded] = useState({ period: initial.query, data: initial.data });
  const [columns, setColumns] = useState(lastColumns);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const ok = query.from !== "" && query.to !== "" && query.from <= query.to && daysBetween(query) <= 92;

  const { lines, rows } = useMemo(() => {
    const all: AppLine[] = data.lines.map((l) => ({ ...l, gross: baht(l.gross), fee: baht(l.fee), net: baht(l.net) }));
    const bills: KeyedOrder[] = data.bills.map((b) => ({ ...b, total: baht(b.total) }));
    return {
      lines: all.filter((l) => l.date >= period.from && l.date <= period.to),
      rows: checkPayouts({ lines: all, bills, covered: data.statements, ...period }),
    };
  }, [data, period]);
  const totals = useMemo(() => payoutTotals(lines, rates), [lines, rates]);
  const todo = rows.filter((r) => r.status !== "ok").length;

  /** One change at a time, then the period again. Returns whether it worked. */
  async function run(change?: () => Promise<unknown>, next: DeliveryReportQuery = period, onError = setError): Promise<boolean> {
    setBusy(true);
    onError(null);
    try {
      await change?.();
      setLoaded({ period: next, data: await getPayouts(branchId, next) });
      setQuery(next);
      return true;
    } catch (err) {
      onError(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(body: StatementBody, file: DeliveryReportQuery) {
    const done = await run(() => importStatement(branchId, body), daysBetween(file) <= 92 ? file : { from: file.from, to: addDays(file.from, 92) }, setRefused);
    if (done) {
      setColumns({ ...columns, [body.app]: body.columns });
      toast.success("นำเข้าไฟล์แล้ว");
    }
    return done;
  }

  async function remove(s: Statement) {
    const sure = await confirm({ title: "ลบไฟล์นี้?", description: `${deliveryAppName(s.app)} ${s.fileName} ออร์เดอร์ในไฟล์จะหายจากการเทียบ บิลของร้านไม่เปลี่ยน`, confirmLabel: "ลบไฟล์", tone: "danger" });
    if (sure && (await run(() => deleteStatement(branchId, s.id)))) toast.success("ลบไฟล์แล้ว");
  }

  const save = (what: string, table: ReturnType<typeof checkSheet>) => downloadCsv(`delivery-${what}-${branchCode}-${period.from}-${period.to}.csv`, table);

  return (
    <div className="space-y-6">
      {canEdit && <ImportPanel lastColumns={columns} busy={busy} error={refused} onImport={add} onReset={() => setRefused(null)} />}
      {error && <ErrorNotice message={error} />}
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (ok) void run(undefined, query); }}>
        <Field label="ตั้งแต่"><Input type="date" max={today} value={query.from} onChange={(e) => setQuery({ ...query, from: e.target.value })} /></Field>
        <Field label="ถึง"><Input type="date" max={today} value={query.to} onChange={(e) => setQuery({ ...query, to: e.target.value })} /></Field>
        <Button type="submit" variant="secondary" className="h-11" loading={busy} disabled={!ok}>ดูช่วงนี้</Button>
        {!ok && <p className="pb-3 text-sm text-stone-600">เลือกได้ครั้งละไม่เกิน 3 เดือน</p>}
      </form>

      {data.statements.length === 0 ? (
        <Panel title="ยังไม่มีรายงานของช่วงนี้">
          <EmptyState icon="receipt" title="นำเข้าไฟล์จากแอปก่อน แล้วระบบจะเทียบให้">ออร์เดอร์ที่คีย์ไว้ช่วงนี้ {num(data.bills.filter((b) => b.date >= period.from && b.date <= period.to).length)} รายการ</EmptyState>
        </Panel>
      ) : (
        <div className="space-y-6" aria-busy={busy}>
          <StatRow>
            <Stat label="ขายในแอป" value={thb(toBaht(sum(totals.map((t) => t.gross))))} hint={`${num(sum(totals.map((t) => t.orders)))} ออร์เดอร์`} />
            <Stat label="ค่า GP รวม VAT" value={thb(toBaht(sum(totals.map((t) => t.fee))))} />
            <Stat label="แอปโอน" value={thb(toBaht(sum(totals.map((t) => t.net))))} hint="ตามรายงานของแอป" />
            <Stat label="ต้องตรวจ" value={num(todo)} tone={todo > 0 ? "warn" : "default"} hint="ออร์เดอร์ที่ไม่ตรงกับบิล" />
          </StatRow>
          <Panel title="แต่ละแอปหักไปเท่าไร" description="อัตราที่ควรเป็นคิดจาก GP ที่ตั้งไว้ บวก VAT 7% ของค่า GP">
            <ul className="divide-y divide-stone-100">
              {totals.map((t) => (
                <li key={t.app} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <div>
                    <p className="font-medium text-stone-900">{deliveryAppName(t.app)}</p>
                    <p className="text-sm text-stone-600">
                      ขาย {thb(toBaht(t.gross))} · GP {thb(toBaht(t.fee))}
                      {t.deducted !== 0 && ` · ส่วนลดและรายการหักอื่น ${thb(toBaht(t.deducted))}`}{t.other !== 0 && ` · โฆษณาและปรับปรุง ${thb(toBaht(t.other))}`}
                    </p>
                    <p className={t.overcharged ? "text-sm font-medium text-amber-800" : "text-sm text-stone-600"}>
                      หักจริง {num(t.rate)}%{t.agreed === null ? " · ยังไม่ได้ตั้ง GP ของแอปนี้" : ` · ควรเป็น ${num(t.agreed)}%${t.overcharged ? " หักเกินที่ตั้งไว้" : ""}`}
                    </p>
                  </div>
                  <p className="text-sm text-stone-600 sm:text-right">แอปโอน <span className="font-semibold tabular-nums text-stone-900">{thb(toBaht(t.net))}</span></p>
                </li>
              ))}
            </ul>
          </Panel>
          <CheckList key={`${period.from}${period.to}${data.statements.length}`} rows={rows} />
          <StatementList statements={data.statements} canEdit={canEdit} busy={busy} onDelete={(s) => void remove(s)}
            onReceived={(s, received) => void run(() => saveReceived(branchId, s.id, { received }))} />
          <Panel title="ไฟล์ส่งบัญชี" description="ยอดขายใช้ราคาก่อนหัก GP แยกค่า GP เป็นค่าใช้จ่าย ให้คนทำบัญชีตรวจกับใบกำกับภาษีของแอปก่อนบันทึก">
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => save("flowaccount-sales", flowAccountSales(lines))}>ยอดขายสำหรับ FlowAccount</Button>
              <Button variant="secondary" onClick={() => save("peak-sales", peakSales(lines, hasVat))}>ยอดขายสำหรับ PEAK</Button>
              <Button variant="secondary" onClick={() => save("expenses", payoutExpenses(lines))}>ค่า GP และรายการหัก</Button>
              <Button variant="secondary" onClick={() => save("check", checkSheet(rows))}>ผลเทียบรายออร์เดอร์</Button>
            </div>
            <p className="mt-3 text-sm text-stone-600">FlowAccount เลือกนำเข้าด้วยเทมเพลตที่กำหนดเอง ส่วน PEAK ให้คัดลอกลงไฟล์ตัวอย่างที่โหลดจาก PEAK ถ้าส่งยอดขายทั้งร้านอยู่แล้ว ไม่ต้องส่งไฟล์ยอดขายนี้ซ้ำ</p>
          </Panel>
        </div>
      )}
    </div>
  );
}

const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
