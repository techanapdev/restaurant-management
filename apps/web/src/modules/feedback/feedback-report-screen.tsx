"use client";
import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Badge, Button, EmptyState, ErrorNotice, Field, Input, Panel, Stat, StatRow, Switch, Tabs } from "@/components/ui";
import { useSave } from "@/hooks/use-save";
import { num, shopDay, time, weekdayDate } from "@/lib/format";
import * as feedbackApi from "./api-client";
import { SCORE_LABELS } from "./constants";
import type { BranchFeedback, DaysQuery } from "./schema";

const NUM = "px-3 py-2.5 text-right tabular-nums";
const oneDigit = (n: number) => n.toFixed(1);

/** Ratings of a branch: the period, each day, and what customers wrote. */
export function FeedbackReportScreen({ branchId, today, query, report, canSet }: {
  branchId: string;
  today: string;
  query: DaysQuery;
  report: BranchFeedback;
  /** May turn asking on and off. */
  canSet: boolean;
}) {
  const router = useRouter();
  const path = usePathname();
  const [loading, start] = useTransition();
  const { save, busy, error } = useSave();
  const [days, setDays] = useState(query);
  const [show, setShow] = useState<"all" | "low">("all");
  const length = (Date.parse(days.to) - Date.parse(days.from)) / 86_400_000 + 1;
  const ok = length >= 1 && length <= 92;

  const count = report.scores.reduce((a, b) => a + b, 0);
  const average = count > 0 ? report.scores.reduce((sum, n, i) => sum + n * (i + 1), 0) / count : null;
  const low = (report.scores[0] ?? 0) + (report.scores[1] ?? 0);
  const answers = report.answers.filter((a) => show === "all" || a.score <= 2);

  return (
    <div className="space-y-6">
      {error && <ErrorNotice message={error} />}
      <Panel title="รับคะแนนจากลูกค้า" description="ใบเสร็จของบิลที่จ่ายแล้วจะมี QR ให้คะแนนต่อท้าย และเปิด QR จากหน้าเช็กบิลให้ลูกค้าสแกนได้">
        {canSet
          ? <Switch className="min-h-11" label="เปิดรับคะแนน" checked={report.enabled} disabled={busy}
              onChange={(on) => void save(on ? "เปิดรับคะแนนแล้ว" : "ปิดรับคะแนนแล้ว", () => feedbackApi.setFeedback(branchId, on))} />
          : <p className="text-sm text-stone-700">{report.enabled ? "เปิดอยู่" : "ปิดอยู่ ผู้ที่ตั้งค่าสาขาได้เป็นคนเปิด"}</p>}
      </Panel>

      <Panel title="คะแนน" description="นับตามวันที่ลูกค้ามากิน">
        <form className="mb-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (ok) start(() => router.push(`${path}?from=${days.from}&to=${days.to}`, { scroll: false })); }}>
          <Field label="ตั้งแต่"><Input type="date" max={today} value={days.from} onChange={(e) => setDays({ ...days, from: e.target.value })} /></Field>
          <Field label="ถึง"><Input type="date" max={today} value={days.to} onChange={(e) => setDays({ ...days, to: e.target.value })} /></Field>
          <Button type="submit" variant="secondary" className="h-11" loading={loading} disabled={!ok}>ดูรายงาน</Button>
        </form>
        {!ok && <p className="mb-4 text-sm text-red-700">เลือกได้ครั้งละไม่เกิน 92 วัน</p>}
        {average === null ? (
          <EmptyState title="ช่วงนี้ยังไม่มีคะแนน">{report.enabled ? "คะแนนจะขึ้นที่นี่เมื่อลูกค้าสแกน QR จากใบเสร็จ" : "เปิดรับคะแนนก่อน แล้ว QR จะอยู่ท้ายใบเสร็จ"}</EmptyState>
        ) : (
          <div aria-busy={loading} className="space-y-6">
            <StatRow>
              <Stat label="คะแนนเฉลี่ย" value={`${oneDigit(average)} / 5`} />
              <Stat label="คนให้คะแนน" value={num(count)} hint={`จาก ${num(report.bills)} บิล`} />
              <Stat label="ให้ 1-2 คะแนน" value={num(low)} />
            </StatRow>
            <div className="grid gap-6 lg:grid-cols-2">
              <ul className="space-y-2 text-sm" aria-label="จำนวนต่อคะแนน">
                {[5, 4, 3, 2, 1].map((s) => {
                  const n = report.scores[s - 1] ?? 0;
                  return (
                    <li key={s} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-3">
                      <span>{s} {SCORE_LABELS[s - 1]}</span>
                      <span aria-hidden className="h-2 rounded-r bg-stone-100"><span className="block h-full rounded-r bg-brand-600" style={{ width: `${(n / count) * 100}%` }} /></span>
                      <span className="text-right tabular-nums">{num(n)}</span>
                    </li>
                  );
                })}
              </ul>
              <div className="max-h-80 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-stone-200 text-stone-600">
                    <th scope="col" className="py-2.5 text-left font-medium">วัน</th>
                    {["เฉลี่ย", "คนให้", "1-2 คะแนน"].map((h) => <th key={h} scope="col" className={`${NUM} font-medium`}>{h}</th>)}
                  </tr></thead>
                  <tbody className="divide-y divide-stone-100">
                    {[...report.days].reverse().map((d) => (
                      <tr key={d.day}>
                        <th scope="row" className="py-2.5 text-left font-normal text-stone-900">{weekdayDate(d.day)}</th>
                        <td className={`${NUM} font-medium text-stone-900`}>{oneDigit(Number(d.average))}</td>
                        <td className={NUM}>{num(d.count)}</td>
                        <td className={NUM}>{num(d.low)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </Panel>

      {count > 0 && (
        <Panel title="คำติชม" description={report.answers.length >= 200 ? "แสดง 200 รายการล่าสุด เลือกช่วงวันสั้นลงเพื่อดูที่เหลือ" : undefined}>
          <Tabs<"all" | "low"> label="กรองคำติชม" value={show} onChange={setShow} options={[{ value: "all", label: "ทั้งหมด" }, { value: "low", label: "1-2 คะแนน" }]} />
          {answers.length === 0 ? <p className="pt-4 text-sm text-stone-600">{show === "low" ? "ไม่มีใครให้ 1-2 คะแนนในช่วงนี้" : "ยังไม่มีใครเขียนข้อความ"}</p> : (
            <ul className="divide-y divide-stone-100">
              {answers.map((a) => (
                <li key={a.billId} className="flex gap-3 py-3">
                  <Badge tone={a.score <= 2 ? "danger" : "neutral"} className="mt-0.5 h-fit shrink-0">{a.score} {SCORE_LABELS[a.score - 1]}</Badge>
                  <div className="min-w-0 text-sm">
                    <p className="break-words text-stone-900">{a.comment ?? <span className="text-stone-500">ไม่ได้เขียนข้อความ</span>}</p>
                    <p className="mt-0.5 text-stone-500">{[weekdayDate(shopDay(a.at)), `${time(a.at)} น.`, a.place].filter(Boolean).join(" · ")}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </div>
  );
}
