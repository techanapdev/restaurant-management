"use client";
import { useMemo, useState } from "react";
import { CHECK_NAMES, deliveryAppName, toBaht, type CheckRow, type CheckStatus } from "@rm/restaurant";
import { Badge, Button, EmptyState, Panel, Tabs } from "@/components/ui";
import { date, num, thb } from "@/lib/format";

const TONES: Record<CheckStatus, "danger" | "warn" | "success"> = { not_paid: "danger", cancelled: "danger", amount: "warn", no_bill: "warn", ok: "success" };
const WHAT_TO_DO: Record<CheckStatus, string | null> = {
  not_paid: "ร้านทำอาหารและปิดบิลแล้ว แต่ไม่มีในไฟล์ของแอป ตรวจเลขที่คีย์ หรือทวงกับแอป",
  cancelled: "แอปบันทึกว่ายกเลิก แต่ร้านรับเงินไว้ในระบบ ตรวจว่าแอปชดเชยให้หรือไม่",
  amount: "ราคาที่ขายในแอปไม่เท่ากับที่คีย์",
  no_bill: "แอปมีออร์เดอร์นี้ แต่พนักงานไม่ได้คีย์หรือยังไม่ได้ปิดบิล",
  ok: null,
};
const PAGE = 50;

/** Each order side by side: what the app says, what the till has. What needs a person comes first. */
export function CheckList({ rows }: { rows: readonly CheckRow[] }) {
  const [tab, setTab] = useState<"todo" | "all">("todo");
  const [shown, setShown] = useState(PAGE);
  const todo = useMemo(() => rows.filter((r) => r.status !== "ok"), [rows]);
  const list = tab === "todo" ? todo : rows;

  return (
    <Panel title="เทียบทีละออร์เดอร์" description="ต่างกันไม่เกิน 1 บาทถือว่าตรง">
      <Tabs label="ออร์เดอร์ที่แสดง" value={tab} onChange={(t) => { setTab(t); setShown(PAGE); }}
        options={[{ value: "todo", label: `ต้องตรวจ ${num(todo.length)}` }, { value: "all", label: `ทั้งหมด ${num(rows.length)}` }]} />
      {list.length === 0 ? <EmptyState icon="check" title={rows.length === 0 ? "ช่วงนี้ไม่มีออร์เดอร์ให้เทียบ" : "ตรงกันทุกออร์เดอร์"} /> : (
        <ul className="divide-y divide-stone-100">
          {list.slice(0, shown).map((r) => {
            const { line, bill } = r;
            return (
              <li key={`${r.app}-${line?.kind}-${line?.ref}-${line?.date}-${bill?.id}`} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium break-all text-stone-900">{deliveryAppName(r.app)} {line?.ref ?? bill?.ref ?? "ไม่ได้ใส่เลข"}</span>
                    <Badge tone={TONES[r.status]}>{CHECK_NAMES[r.status]}</Badge>
                    {r.guessed && <Badge>จับคู่จากวันและยอด</Badge>}
                  </p>
                  <p className="mt-0.5 text-sm text-stone-600">
                    {date(r.date)}{line && bill && line.ref !== bill.ref && ` · คีย์ไว้เป็น ${bill.ref ?? "ไม่มีเลข"}`}{WHAT_TO_DO[r.status] && ` · ${WHAT_TO_DO[r.status]}`}
                  </p>
                </div>
                <dl className="flex gap-5 text-sm sm:text-right">
                  <div><dt className="text-stone-500">ในแอป</dt><dd className="font-medium tabular-nums text-stone-900">{line ? thb(toBaht(line.gross)) : "ไม่มี"}</dd></div>
                  <div><dt className="text-stone-500">บิลร้าน</dt><dd className="font-medium tabular-nums text-stone-900">{bill ? thb(toBaht(bill.total)) : "ไม่มี"}</dd></div>
                </dl>
              </li>
            );
          })}
        </ul>
      )}
      {list.length > shown && <Button variant="secondary" className="mt-4" onClick={() => setShown(shown + PAGE)}>ดูเพิ่มอีก {num(Math.min(PAGE, list.length - shown))} รายการ</Button>}
    </Panel>
  );
}
