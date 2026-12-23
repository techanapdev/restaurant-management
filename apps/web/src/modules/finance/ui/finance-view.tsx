import { cashForecast } from "@rm/platform/billing";
import { BarList, ColumnChart } from "@/components/charts";
import { Badge, Panel, Stat, StatRow } from "@/components/ui";
import { date, num, thb } from "@/lib/format";
import type { PlatformFinance } from "../schema";

const MONTHS = 6;
const LATE = { grace: ["ช่วงผ่อนผัน", "warn"], lapsed: ["หยุดจ่าย", "danger"], trial_ended: ["หมดช่วงทดลอง", "neutral"] } as const;

/** "2027-01" → "ม.ค. 70" (or in full). */
const monthName = (m: string, month: "short" | "long" = "short") =>
  new Intl.DateTimeFormat("th-TH", { month, year: month === "short" ? "2-digit" : "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
const column = (month: string, value: number) => ({ label: monthName(month), title: monthName(month, "long"), value });

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="w-full whitespace-nowrap text-sm [&_td]:px-5 [&_td]:py-3 [&_th]:px-5 [&_th]:py-2.5 [&_td:not(:first-child)]:text-right [&_th:not(:first-child)]:text-right">
        <thead className="border-y border-stone-100 bg-stone-50 text-left text-xs text-stone-600">
          <tr>{head.map((h) => <th key={h} className="font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-stone-100 tabular-nums">{children}</tbody>
      </table>
    </div>
  );
}
const None = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-stone-500">{children}</p>;

/** Income from plans: now, already received, and what to expect. */
export function FinanceView({ f }: { f: PlatformFinance }) {
  const of = (s: keyof PlatformFinance["states"]) => f.states[s] ?? { shops: 0, monthly: 0 };
  const paying = of("paying").shops + of("grace").shops;
  const monthly = Number(of("paying").monthly) + Number(of("grace").monthly);
  const thisMonth = f.received.at(-1)!;
  const forecast = cashForecast(f.firstDue, thisMonth.month, MONTHS);
  const late = of("grace").shops + of("lapsed").shops;
  return (
    <div className="space-y-6">
      <StatRow>
        <Stat label="รายได้ประจำต่อเดือน" value={thb(monthly)} hint={`${num(paying)} ร้านที่จ่ายอยู่`} />
        <Stat label="รับแล้วเดือนนี้" value={thb(thisMonth.amount)} hint={`เดือนก่อน ${thb(f.received.at(-2)?.amount ?? 0)}`} />
        <Stat label="ครบกำหนดใน 30 วัน" value={thb(f.windows[0]!.amount)} hint={`${num(f.windows[0]!.shops)} ร้าน`} />
        <Stat label="ค้างชำระ" value={`${num(late)} ร้าน`} tone={late ? "warn" : "default"} hint={`หยุดจ่ายใน 30 วันที่ผ่านมา ${num(f.lapsed30)} ร้าน`} />
      </StatRow>

      <Panel title="เงินที่คาดว่าจะเข้า 6 เดือน" description="คิดจากร้านที่จ่ายอยู่ตอนนี้ โดยถือว่าทุกร้านจ่ายต่อทุกเดือนและไม่เปลี่ยนแพ็กเกจ">
        <ColumnChart label="เงินที่คาดว่าจะเข้าต่อเดือน" valueLabel="คาดว่าจะเข้า" data={forecast.map((m) => column(m.month, m.auto + m.manual))} />
        <div className="mt-5">
          <Table head={["เดือน", "ตัดบัตรเอง", "ร้านต้องกดจ่าย", "รวม", "ถ้าร้านทดลองจ่ายต่อ"]}>
            {forecast.map((m) => (
              <tr key={m.month}>
                <td>{monthName(m.month, "long")}</td><td>{thb(m.auto)}</td><td>{thb(m.manual)}</td>
                <td className="font-medium text-stone-900">{thb(m.auto + m.manual)}</td><td className="text-stone-500">+{thb(m.trial)}</td>
              </tr>
            ))}
          </Table>
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Panel title="รอบจ่ายที่จะถึง" description={f.windows.map((w) => `${w.days} วัน ${thb(w.amount)}`).join(" · ")}>
          {f.upcoming.length === 0 ? <None>ไม่มีรอบจ่ายใน 90 วัน</None> : (
            <Table head={["ร้าน", "ครบกำหนด", "ยอด"]}>
              {f.upcoming.map((u) => (
                <tr key={u.id}>
                  <td><span className="font-medium text-stone-900">{u.name}</span><span className="block text-stone-500">{u.plan} · {u.trial ? "จบช่วงทดลอง" : u.auto ? "ตัดบัตรเอง" : "ร้านต้องกดจ่าย"}</span></td>
                  <td>{date(u.dueAt)}</td><td className={u.trial ? "text-stone-500" : undefined}>{thb(u.amount)}</td>
                </tr>
              ))}
            </Table>
          )}
        </Panel>
        <Panel title="ร้านที่ต้องตามเก็บ" description="ผ่อนผันได้ 7 วันหลังครบกำหนด แล้วเปิดบิลใหม่ไม่ได้">
          {f.late.length === 0 ? <None>ไม่มีร้านค้างชำระ</None> : (
            <Table head={["ร้าน", "ตั้งแต่", "ยอดต่อเดือน"]}>
              {f.late.map((l) => (
                <tr key={l.id}>
                  <td><span className="font-medium text-stone-900">{l.name}</span> <Badge tone={LATE[l.state][1]}>{LATE[l.state][0]}</Badge></td>
                  <td>{date(l.since)}</td><td>{thb(l.amount)}</td>
                </tr>
              ))}
            </Table>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Panel title="รับแล้ว 6 เดือน" description="ค่าแพ็กเกจที่จ่ายผ่านระบบสำเร็จ">
          <ColumnChart label="เงินที่รับแล้วต่อเดือน" valueLabel="รับแล้ว" highlight={f.received.length - 1} data={f.received.map((r) => column(r.month, Number(r.amount)))} />
        </Panel>
        <Panel title="รายได้ประจำตามแพ็กเกจ">
          <BarList format={thb} emptyText="ยังไม่มีร้านที่จ่ายอยู่"
            items={f.plans.map((p) => ({ key: p.plan, label: p.plan, detail: `${num(p.shops)} ร้าน`, value: Number(p.monthly) }))} />
          <dl className="mt-5 divide-y divide-stone-100 border-t border-stone-100 text-sm">
            {([["ทดลองใช้อยู่", "trial"], ["หมดช่วงทดลอง ยังไม่จ่าย", "trial_ended"], ["ใช้งานแต่ยังไม่เริ่มเก็บเงิน", "unbilled"], ["พาร์ตเนอร์เก็บเงินเอง", "partner"], ["ระงับหรือปิด", "stopped"]] as const).map(([label, s]) => (
              <div key={s} className="flex justify-between py-2.5"><dt className="text-stone-600">{label}</dt><dd className="tabular-nums text-stone-900">{num(of(s).shops)} ร้าน</dd></div>
            ))}
          </dl>
        </Panel>
      </div>

      <Panel title="ค่าคอมมิชชันพาร์ตเนอร์" description="คิดจากค่าแพ็กเกจที่เราเก็บได้จากร้านที่พาร์ตเนอร์ขาย ร้านที่พาร์ตเนอร์เก็บเงินเองไม่รวม ระบบยังไม่บันทึกว่าโอนให้แล้วเท่าไร">
        {f.partners.length === 0 ? <None>ยังไม่มีพาร์ตเนอร์</None> : (
          <Table head={["พาร์ตเนอร์", "ร้านที่ขาย", "เก็บเงินเอง", "อัตรา", "เดือนนี้", "สะสมทั้งหมด"]}>
            {f.partners.map((p) => (
              <tr key={p.id}>
                <td className="font-medium text-stone-900">{p.name}</td><td>{num(p.shops)}</td><td>{num(p.billedByThem)}</td>
                <td>{num(Number(p.rate) * 100)}%</td><td>{thb(p.earnedMonth)}</td><td>{thb(p.earnedTotal)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </div>
  );
}
