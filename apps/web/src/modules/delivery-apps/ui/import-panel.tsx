"use client";
import { useRef, useState } from "react";
import { DELIVERY_APPS, PAYOUT_FIELDS, sum, toBaht, type DeliveryApp } from "@rm/restaurant";
import { Button, ErrorNotice, Field, Panel, Select } from "@/components/ui";
import { date, num, thb } from "@/lib/format";
import { useReportFile } from "../hooks/use-report-file";
import type { Statement, StatementBody } from "../schema";

const letter = (at: number): string => (at >= 26 ? letter(Math.floor(at / 26) - 1) : "") + String.fromCharCode(65 + (at % 26));

/** Open an app's report, check what was understood, and add it. */
export function ImportPanel({ lastColumns, busy, error, onImport, onReset }: {
  lastColumns: Partial<Record<DeliveryApp, Statement["columns"]>>;
  busy: boolean;
  /** Why the last file was refused. */
  error: string | null;
  /** Resolves true once the file is kept. */
  onImport: (body: StatementBody, period: { from: string; to: string }) => Promise<boolean>;
  onReset: () => void;
}) {
  const [app, setApp] = useState<DeliveryApp>("lineman");
  const report = useReportFile(app, lastColumns);
  const { file, read } = report;
  const picker = useRef<HTMLInputElement>(null);
  const reading = read?.reading;

  async function add() {
    const body = report.body();
    if (body && reading && (await onImport(body, { from: reading.from, to: reading.to }))) report.close();
  }

  return (
    <Panel title="นำเข้ารายงานจากแอป" description="ดาวน์โหลดรายงานรายการขายหรือยอดโอนจากแอปร้านค้า เป็น Excel (.xlsx) หรือ CSV ชื่อและเบอร์ลูกค้าในไฟล์ไม่ถูกส่งออกจากเครื่องนี้">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="แอป">
          <Select<DeliveryApp> value={app} disabled={busy} options={DELIVERY_APPS.map((a) => ({ value: a.key, label: a.name }))}
            onChange={(e) => { const next = e.target.value as DeliveryApp; setApp(next); report.forApp(next); }} />
        </Field>
        <div className="sm:self-end">
          <Button variant={file ? "secondary" : "primary"} className="h-11" loading={report.opening} disabled={busy} onClick={() => picker.current?.click()}>{file ? "เลือกไฟล์อื่น" : "เลือกไฟล์รายงาน"}</Button>
          <input ref={picker} type="file" accept=".xlsx,.csv,.txt" className="sr-only" tabIndex={-1} aria-hidden
            onChange={(e) => { const picked = e.target.files?.[0]; e.target.value = ""; if (picked) { onReset(); void report.open(picked); } }} />
        </div>
      </div>
      {report.error && <div className="mt-4"><ErrorNotice message={report.error} /></div>}

      {file && read && (
        <div className="mt-5 space-y-5 border-t border-stone-200 pt-5">
          <div>
            <p className="font-medium break-all text-stone-900">{file.name}</p>
            <p className="mt-0.5 text-sm text-stone-600">ระบบเดาคอลัมน์จากชื่อหัวตาราง ตรวจให้ตรงก่อนนำเข้า ครั้งต่อไปจะจำให้</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {file.sheets.length > 1 && (
              <Field label="ชีต"><Select value={String(file.sheet)} options={file.sheets.map((s, i) => ({ value: String(i), label: s.name }))} onChange={(e) => report.setSheet(Number(e.target.value))} /></Field>
            )}
            <Field label="แถวหัวตาราง">
              <Select value={String(file.row)} className="truncate pr-9" onChange={(e) => report.setRow(Number(e.target.value))}
                options={file.sheets[file.sheet]!.rows.slice(0, 40).flatMap((r, i) => {
                  const text = r.filter(Boolean).join(", ");
                  return text || i === file.row ? [{ value: String(i), label: `แถว ${i + 1}: ${text.slice(0, 60)}` }] : [];
                })} />
            </Field>
          </div>
          <fieldset className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <legend className="mb-3 font-medium text-stone-900">คอลัมน์ในไฟล์</legend>
            {PAYOUT_FIELDS.map((f) => (
              <Field key={f.key} label={f.required ? f.name : <>{f.name} <span className="font-normal text-stone-500">(ถ้ามี)</span></>}>
                <Select value={file.columns[f.key] === undefined ? "" : String(file.columns[f.key])}
                  onChange={(e) => report.setColumn(f.key, e.target.value === "" ? undefined : Number(e.target.value))}
                  options={[{ value: "", label: f.required ? "เลือกคอลัมน์" : "ไม่มี" }, ...read.headings.map((h, i) => ({ value: String(i), label: h || `คอลัมน์ ${letter(i)}` }))]} />
              </Field>
            ))}
          </fieldset>
          {read.stores.length > 1 && (
            <Field label="สาขานี้ในไฟล์ชื่อว่า" className="sm:max-w-sm">
              <Select value={file.store} onChange={(e) => report.setStore(e.target.value)} options={[{ value: "", label: "เลือกสาขา" }, ...read.stores.map((s) => ({ value: s, label: s }))]} />
            </Field>
          )}

          {read.problem && <p role="status" className="text-sm font-medium text-amber-800">{read.problem}</p>}
          {reading && (
            <div className="space-y-4">
              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm lg:grid-cols-4">
                {[
                  ["ช่วงวันที่", reading.from === reading.to ? date(reading.from) : `${date(reading.from)} ถึง ${date(reading.to)}`],
                  ["ออร์เดอร์", num(reading.lines.filter((l) => l.kind === "order").length)],
                  ["ยอดขาย", thb(toBaht(sum(reading.lines.map((l) => (l.kind === "order" ? l.gross : 0)))))],
                  ["แอปโอน", thb(toBaht(sum(reading.lines.map((l) => l.net))))],
                ].map(([k, v]) => <div key={k}><dt className="text-stone-600">{k}</dt><dd className="font-semibold tabular-nums text-stone-900">{v}</dd></div>)}
              </dl>
              <div className="overflow-x-auto rounded-lg border border-stone-200">
                <table className="w-full min-w-lg text-sm">
                  <caption className="px-3 py-2 text-left text-stone-600">ตัวอย่าง 3 รายการแรกที่อ่านได้</caption>
                  <thead><tr className="border-y border-stone-200 text-stone-600">
                    {["เลขออร์เดอร์", "วันที่", "ยอดขาย", "GP รวม VAT", "ร้านได้รับ"].map((h, i) => <th key={h} scope="col" className={i > 1 ? "px-3 py-2 text-right font-medium" : "px-3 py-2 text-left font-medium"}>{h}</th>)}
                  </tr></thead>
                  <tbody className="divide-y divide-stone-100">
                    {reading.lines.slice(0, 3).map((l, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2">{l.ref ?? l.label ?? "รายการอื่น"}</td>
                        <td className="px-3 py-2">{date(l.date)}</td>
                        {[l.gross, l.fee, l.net].map((v, j) => <td key={j} className="px-3 py-2 text-right tabular-nums">{thb(toBaht(v))}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {reading.skipped.length > 0 && (
                <p className="text-sm text-amber-800">
                  ข้าม {num(reading.skipped.length)} แถวที่อ่านไม่ได้: {reading.skipped.slice(0, 5).map((s) => `แถว ${s.row} ${s.reason}`).join(", ")}{reading.skipped.length > 5 && " และอื่น ๆ"}
                </p>
              )}
            </div>
          )}
          {error && <ErrorNotice message={error} />}
          <div className="flex flex-wrap gap-2">
            <Button loading={busy} disabled={!reading} onClick={() => void add()}>นำเข้า{reading ? ` ${num(reading.lines.length)} รายการ` : ""}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => { onReset(); report.close(); }}>ยกเลิก</Button>
          </div>
        </div>
      )}
    </Panel>
  );
}
