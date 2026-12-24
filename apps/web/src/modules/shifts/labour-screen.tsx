"use client";
import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { hoursText, labourPercent, WAGE_UNIT_TH } from "@rm/restaurant";
import { Badge, Button, EmptyState, Field, Input, Panel, Stat, StatRow } from "@/components/ui";
import { cn } from "@/lib/cn";
import { downloadCsv } from "@/lib/download-csv";
import { num, thb, weekdayDate } from "@/lib/format";
import type { DaysQuery, Labour, LabourPerson } from "./schema";
import { WageDialog } from "./ui/wage-dialog";

const NUM = "px-1.5 py-2.5 sm:px-3 text-right tabular-nums";
/** Columns that would push the percentage off a phone. */
const WIDE = "max-sm:hidden";
const percent = (cost: number, sales: number) => {
  const p = labourPercent(cost, sales);
  return p === null ? "-" : `${num(p)}%`;
};

/** What labour costs next to sales: the period, each day, each person. */
export function LabourScreen({ branchId, branchCode, today, query, labour }: { branchId: string; branchCode: string; today: string; query: DaysQuery; labour: Labour }) {
  const router = useRouter();
  const path = usePathname();
  const [loading, start] = useTransition();
  const [days, setDays] = useState(query);
  const [editing, setEditing] = useState<LabourPerson | null>(null);
  const length = (Date.parse(days.to) - Date.parse(days.from)) / 86_400_000 + 1;
  const ok = length >= 1 && length <= 92;
  const sum = (key: "cost" | "sales" | "minutes") => labour.days.reduce((n, d) => n + Number(d[key]), 0);
  const [cost, sales, minutes] = [sum("cost"), sum("sales"), sum("minutes")];
  const shown = labour.days.filter((d) => d.minutes > 0 || Number(d.cost) > 0 || Number(d.sales) > 0).reverse();
  const unpaid = labour.people.filter((p) => !p.known).length;

  const save = () => {
    downloadCsv(`labour-${branchCode}-${query.from}-${query.to}.csv`, [
      ["พนักงาน", "วันทำงาน", "ชั่วโมง", "ค่าแรง"],
      ...labour.people.map((p) => [p.name, p.days, Math.round((p.minutes / 60) * 100) / 100, p.cost === null ? null : Number(p.cost)]),
    ]);
  };

  return (
    <div className="space-y-6">
      <Panel title="ค่าแรงเทียบยอดขาย" description="ยอดขายจากบิลที่จ่ายแล้วก่อน VAT ค่าแรงจากเวลาที่ลงจริง">
        <form className="mb-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (ok) start(() => router.push(`${path}?from=${days.from}&to=${days.to}`, { scroll: false })); }}>
          <Field label="ตั้งแต่"><Input type="date" max={today} value={days.from} onChange={(e) => setDays({ ...days, from: e.target.value })} /></Field>
          <Field label="ถึง"><Input type="date" max={today} value={days.to} onChange={(e) => setDays({ ...days, to: e.target.value })} /></Field>
          <Button type="submit" variant="secondary" className="h-11" loading={loading} disabled={!ok}>ดูรายงาน</Button>
        </form>
        {!ok && <p className="mb-4 text-sm text-red-700">เลือกได้ครั้งละไม่เกิน 92 วัน</p>}
        <div aria-busy={loading} className="space-y-4">
          <StatRow>
            <Stat label="ค่าแรงต่อยอดขาย" value={percent(cost, sales)} hint={sales > 0 ? undefined : "ช่วงนี้ยังไม่มียอดขาย"} />
            <Stat label="ค่าแรง" value={thb(cost)} />
            <Stat label="ยอดขายก่อน VAT" value={thb(sales)} />
            <Stat label="ชั่วโมงทำงาน" value={hoursText(minutes)} />
          </StatRow>
          {unpaid > 0 && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {unpaid} คนทำงานแล้วแต่ยังไม่ตั้งค่าแรง ค่าแรงจริงสูงกว่านี้ ตั้งได้ในตารางพนักงานด้านล่าง
            </p>
          )}
          {shown.length === 0 ? <EmptyState icon="clock" title="ช่วงนี้ยังไม่มีเวลางานหรือยอดขาย">พนักงานลงเวลาได้ที่หน้า PIN ของเครื่องร้าน</EmptyState> : (
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-stone-200 text-stone-600">
                  <th scope="col" className="py-2.5 pl-5 pr-1.5 text-left font-medium">วัน</th>
                  {["ชั่วโมง", "ค่าแรง", "ยอดขาย", "ค่าแรง %"].map((h) => <th key={h} scope="col" className={cn(NUM, "font-medium last:pr-5", h === "ชั่วโมง" && WIDE)}>{h}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-stone-100">
                  {shown.map((d) => (
                    <tr key={d.day}>
                      <th scope="row" className="py-2.5 pl-5 pr-1.5 text-left font-normal text-stone-900">{weekdayDate(d.day)}{!d.known && <Badge tone="warn" className="sm:ml-2">ค่าแรงไม่ครบ</Badge>}</th>
                      <td className={cn(NUM, WIDE)}>{hoursText(d.minutes)}</td>
                      <td className={NUM}>{thb(d.cost)}</td>
                      <td className={NUM}>{thb(d.sales)}</td>
                      <td className={cn(NUM, "pr-5 font-medium text-stone-900")}>{percent(Number(d.cost), Number(d.sales))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Panel>

      <Panel title="พนักงาน" description="เห็นและตั้งค่าแรงได้เฉพาะคนที่ตำแหน่งต่ำกว่าคุณ"
        action={labour.people.length > 0 && <Button variant="secondary" onClick={save}>ดาวน์โหลด CSV</Button>}>
        {labour.people.length === 0 ? <EmptyState icon="users" title="สาขานี้ยังไม่มีพนักงาน" /> : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-stone-200 text-stone-600">
                <th scope="col" className="py-2.5 pl-5 pr-1.5 text-left font-medium">ชื่อ</th>
                {["วัน", "ชั่วโมง", "ค่าแรงช่วงนี้", "อัตรา"].map((h) => <th key={h} scope="col" className={cn(NUM, "font-medium last:pr-5", (h === "วัน" || h === "ชั่วโมง") && WIDE)}>{h}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-stone-100">
                {labour.people.map((p) => (
                  <tr key={p.userId}>
                    <th scope="row" className="py-2.5 pl-5 pr-1.5 text-left font-normal text-stone-900">{p.name}<span className="block text-xs text-stone-600 sm:hidden">{num(p.days)} วัน {hoursText(p.minutes)}</span></th>
                    <td className={cn(NUM, WIDE)}>{num(p.days)}</td>
                    <td className={cn(NUM, WIDE)}>{hoursText(p.minutes)}</td>
                    <td className={NUM}>{p.cost === null ? "ไม่แสดง" : p.known ? thb(p.cost) : <Badge tone="warn">ยังไม่ครบ</Badge>}</td>
                    <td className={cn(NUM, "pr-5")}>
                      {p.visible ? (
                        <Button size="sm" variant="secondary" className="min-h-11" onClick={() => setEditing(p)} aria-label={`ตั้งค่าแรง ${p.name}`}>
                          {p.wage ? `${thb(p.wage.rate)}/${WAGE_UNIT_TH[p.wage.kind]}` : "ตั้งค่าแรง"}
                        </Button>
                      ) : "ไม่แสดง"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-4 text-sm text-stone-600">รายเดือนเฉลี่ยตามจำนวนวันในเดือน ยังไม่รวมค่าล่วงเวลา ประกันสังคม ทิป และโบนัส ใช้ดูต้นทุน ไม่ใช่สลิปเงินเดือน</p>
      </Panel>
      {editing && <WageDialog branchId={branchId} person={editing} today={today} onClose={() => setEditing(null)} />}
    </div>
  );
}
