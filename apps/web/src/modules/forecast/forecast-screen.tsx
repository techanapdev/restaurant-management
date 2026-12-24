"use client";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { addDaysTo, formatPrepList, ingredientNeeds, paperColumns, portions, scaled, toBaht } from "@rm/restaurant";
import { Badge, Button, EmptyState, Field, Panel, Select, Stat, StatRow } from "@/components/ui";
import { cn } from "@/lib/cn";
import { downloadCsv } from "@/lib/download-csv";
import { num, weekdayDate } from "@/lib/format";
import { printText } from "@/lib/print";
import { DAYS_AHEAD } from "./constants";
import type { BranchForecast } from "./schema";

const NUM = "px-3 py-2.5 text-right tabular-nums";
const CHANGES = [-50, -30, -20, -10, 0, 10, 20, 30, 50, 100];
const WEEKDAY = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];

/** What to expect on one of the next days, and the list to prepare for it. */
export function ForecastScreen({ branch, today, data, stockHref }: { branch: { name: string; code: string }; today: string; data: BranchForecast; stockHref: string }) {
  const router = useRouter();
  const path = usePathname();
  const [loading, start] = useTransition();
  const [change, setChange] = useState(0);
  const { day, forecast, past } = data;
  const dishes = useMemo(() => data.dishes.map((d) => ({ ...d, portions: portions(d.expected, change) })), [data.dishes, change]);
  const needs = useMemo(() => (data.ingredients ? ingredientNeeds(data.ingredients, data.dishes, change) : []), [data, change]);
  const short = needs.filter((n) => n.short);
  const nameOf = (d: string) => (d === today ? "วันนี้" : d === addDaysTo(today, 1) ? "พรุ่งนี้" : null);

  const save = () => downloadCsv(`prep-${branch.code}-${day}.csv`, [
    ["รายการ", "หมวด", "จำนวนที่เตรียม", "หน่วย", "เหลือตอนนี้", "ต้องซื้อเพิ่ม"],
    ...dishes.map((d) => [d.name, d.category, d.portions, "จาน", null, null]),
    ...needs.map((n) => [n.name, "วัตถุดิบ", n.need, n.unit, n.onHand, n.short]),
  ]);
  const print = () => printText(formatPrepList(`${branch.name} · ${weekdayDate(day)}`, [
    { name: "เมนู", lines: dishes.map((d) => ({ name: d.name, amount: `${num(d.portions)} จาน` })) },
    ...(needs.length > 0 ? [{ name: "วัตถุดิบ", lines: needs.map((n) => ({ name: n.name, amount: `${num(n.need)} ${n.unit}` })) }] : []),
  ], paperColumns(80)), 80);

  return (
    <div className="space-y-6" aria-busy={loading}>
      <Panel title={`คาดการณ์${nameOf(day) ? ` ${nameOf(day)}` : ""} ${weekdayDate(day)}`}>
        <div className="mb-4 flex flex-wrap items-start gap-3">
          <Field label="วันที่จะเตรียม">
            <Select className="min-w-52" value={day} disabled={loading} onChange={(e) => start(() => router.push(`${path}?day=${e.target.value}`, { scroll: false }))}
              options={Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => addDaysTo(today, i)).map((d) => ({ value: d, label: [nameOf(d), weekdayDate(d)].filter(Boolean).join(" ") }))} />
          </Field>
          {forecast && (
            <Field label="ปรับตามที่รู้มา" hint="เช่น วันหยุดยาว ฝนตก มีงานใกล้ร้าน">
              <Select className="min-w-52" value={String(change)} onChange={(e) => setChange(Number(e.target.value))}
                options={CHANGES.map((c) => ({ value: String(c), label: c === 0 ? "ตามปกติ" : c > 0 ? `มากกว่าปกติ ${c}%` : `น้อยกว่าปกติ ${-c}%` }))} />
            </Field>
          )}
        </div>
        {!forecast ? (
          <EmptyState icon="clock" title="ข้อมูลยังไม่พอคาดการณ์">ต้องมียอดขายอย่างน้อย 3 วันในช่วง 12 สัปดาห์ที่ผ่านมา</EmptyState>
        ) : (
          <div className="space-y-3">
            <StatRow>
              <Stat label="ยอดขายก่อน VAT" value={`฿${num(Math.round(toBaht(scaled(forecast.sales, change)) / 10) * 10)}`} hint="ประมาณ" />
              <Stat label="บิล" value={num(portions(forecast.bills, change))} />
              <Stat label="ที่ผ่านมาคลาดเคลื่อนเฉลี่ย" value={past ? `${num(past.percent)}%` : "-"} hint={past ? `ลองคาดยอดขายย้อนหลัง ${past.days} วัน` : "ยังมีวันให้เทียบไม่พอ"} />
            </StatRow>
            <p className="text-sm text-stone-600">
              {forecast.basis === "weekday"
                ? `เฉลี่ยจากวัน${WEEKDAY[new Date(`${day}T00:00:00Z`).getUTCDay()]} ${forecast.from.length} ครั้งล่าสุดที่ร้านเปิด ครั้งล่าสุดมีน้ำหนักมากที่สุด`
                : `ยังมีวันเดียวกันของสัปดาห์ไม่พอ จึงเฉลี่ยจาก ${forecast.from.length} วันล่าสุดที่ร้านเปิด`}
              {" "}({forecast.from.map((d) => weekdayDate(d)).join(", ")}) ไม่รู้เรื่องวันหยุด อากาศ หรือโปรโมชัน
            </p>
          </div>
        )}
      </Panel>

      {forecast && (
        <Panel title="เมนูที่ต้องเตรียม" description="นับทุกจานที่ครัวทำ รวมจานในบุฟเฟต์ ปัดขึ้นเป็นจานเต็ม"
          action={dishes.length > 0 && <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => void print()}>พิมพ์ให้ครัว</Button><Button variant="secondary" onClick={save}>ดาวน์โหลด CSV</Button></div>}>
          {dishes.length === 0 ? <EmptyState icon="receipt" title="ยังไม่มีจานให้คาดการณ์">วันที่ใช้คำนวณไม่มีเมนูที่ยังขายอยู่</EmptyState> : (
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-stone-200 text-stone-600">
                  <th scope="col" className="px-5 py-2.5 text-left font-medium">เมนู</th>
                  <th scope="col" className={cn(NUM, "font-medium")}>เตรียม</th>
                  <th scope="col" className={cn(NUM, "pr-5 font-medium")}>เคยขายสูงสุด</th>
                </tr></thead>
                <tbody className="divide-y divide-stone-100">
                  {dishes.map((d) => (
                    <tr key={d.id}>
                      <th scope="row" className="px-5 py-2.5 text-left font-normal text-stone-900">{d.name}{d.category && <span className="block text-xs text-stone-500">{d.category}</span>}</th>
                      <td className={cn(NUM, "font-medium text-stone-900")}>{num(d.portions)}</td>
                      <td className={cn(NUM, "pr-5")}>{num(d.most)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {forecast && data.ingredients && (
        <Panel title="วัตถุดิบที่ใช้" description="จากสูตรของเมนูด้านบน เทียบกับของที่เหลือตอนนี้ (ยังไม่หักที่จะขายก่อนถึงวันนั้น)">
          {needs.length === 0 ? <EmptyState icon="receipt" title="เมนูเหล่านี้ยังไม่มีสูตร">ใส่สูตรที่ เมนู &gt; วัตถุดิบและสูตร แล้วรายการซื้อจะขึ้นที่นี่</EmptyState> : (
            <>
              <p className="mb-1 flex flex-wrap items-center gap-x-3 text-sm text-stone-700">
                {short.length > 0 ? `ต้องซื้อเพิ่ม ${num(short.length)} รายการ` : "ของที่นับไว้พอแล้ว"}
                <Link href={stockHref} className="inline-flex min-h-11 items-center text-brand-700 underline underline-offset-2">ไปหน้าสต็อก</Link>
              </p>
              <div className="-mx-5 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-stone-200 text-stone-600">
                    <th scope="col" className="px-5 py-2.5 text-left font-medium">วัตถุดิบ</th>
                    {["ใช้", "เหลือตอนนี้", "ซื้อเพิ่ม"].map((h) => <th key={h} scope="col" className={cn(NUM, "font-medium last:pr-5")}>{h}</th>)}
                  </tr></thead>
                  <tbody className="divide-y divide-stone-100">
                    {needs.map((n) => (
                      <tr key={n.id}>
                        <th scope="row" className="px-5 py-2.5 text-left font-normal text-stone-900">{n.name}<span className="block text-xs text-stone-500">{n.unit}</span></th>
                        <td className={NUM}>{num(n.need)}</td>
                        <td className={NUM}>{n.onHand === null ? <Badge>ยังไม่นับ</Badge> : num(n.onHand)}</td>
                        <td className={cn(NUM, "pr-5 font-medium", n.short ? "text-red-700" : "text-stone-500")}>{n.short ? num(n.short) : n.short === 0 ? "พอ" : "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Panel>
      )}
    </div>
  );
}
