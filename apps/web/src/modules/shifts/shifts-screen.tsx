"use client";
import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { addDaysTo, hoursText, plannedMinutes, weekDays, type PlannedShift, type TimeEntry } from "@rm/restaurant";
import { Button, EmptyState, Panel, Tabs, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useNow } from "@/hooks/use-now";
import { useSave } from "@/hooks/use-save";
import { weekdayDate } from "@/lib/format";
import * as shiftsApi from "./api-client";
import { dayMonth, fullDay } from "./lib/labels";
import type { ShiftStaff, ShiftWeek } from "./schema";
import { DayCell, type CellActions } from "./ui/day-cell";
import { EntryDialog } from "./ui/entry-dialog";
import { ShiftDialog, type LastTimes } from "./ui/shift-dialog";

type Open =
  | { what: "shift"; person: ShiftStaff; day: string; shift: PlannedShift | null }
  | { what: "entry"; person: ShiftStaff; day: string; entry: TimeEntry | null; shift: PlannedShift | null };

/** The week's plan and how it went. A table from tablets up, one day at a time on phones. */
export function ShiftsScreen({ branchId, monday, today, week }: { branchId: string; monday: string; today: string; week: ShiftWeek }) {
  const days = weekDays(monday);
  const now = useNow(60_000);
  const router = useRouter();
  const path = usePathname();
  const [moving, startMove] = useTransition();
  const { save, busy } = useSave();
  const toast = useToast();
  const [picked, setPicked] = useState(today);
  const day = days.includes(picked) ? picked : monday;
  const [open, setOpen] = useState<Open | null>(null);
  const [last, setLast] = useState<LastTimes>({ from: "10:00", to: "19:00", breakMinutes: 60 });
  const go = (to: string) => startMove(() => router.push(`${path}?week=${to}`, { scroll: false }));

  const actions: CellActions = {
    onShift: (person, d, shift) => setOpen({ what: "shift", person, day: d, shift }),
    onEntry: (person, d, entry, shift) => setOpen({ what: "entry", person, day: d, entry, shift }),
  };
  const cell = (person: ShiftStaff, d: string) => (
    <DayCell person={person} day={d} now={now} {...actions}
      shifts={week.shifts.filter((s) => s.userId === person.userId && s.day === d)}
      entries={week.entries.filter((e) => e.userId === person.userId && e.day === d)} />
  );
  const copy = () => void save("คัดลอกแล้ว", async () => {
    const { added } = await shiftsApi.copyWeek(branchId, monday);
    if (added === 0) toast.info("ไม่มีกะให้คัดลอก", "สัปดาห์ก่อนว่าง หรือมีกะในเวลานั้นแล้ว");
  });
  const missed = week.entries.filter((e) => e.missedOut).length;
  const count = (d: string) => week.shifts.filter((s) => s.day === d).length;

  return (
    <Panel title={`${dayMonth(days[0]!)} – ${dayMonth(days[6]!)}`}
      description={`${week.shifts.length} กะ รวม ${hoursText(plannedMinutes(week.shifts))}`}
      action={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => go(addDaysTo(monday, -7))}>ก่อนหน้า</Button>
          <Button variant="secondary" onClick={() => go(addDaysTo(monday, 7))}>ถัดไป</Button>
        </div>
      }>
      {missed > 0 && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          ลืมลงเวลาออก {missed} ครั้ง ยังไม่นับชั่วโมงและค่าแรง แตะเวลาที่มีเครื่องหมาย ? เพื่อใส่เวลาออก
        </p>
      )}
      {week.staff.length === 0 ? (
        <EmptyState icon="users" title="สาขานี้ยังไม่มีพนักงาน">เพิ่มพนักงานที่หน้าพนักงาน หรือพนักงาน PIN และเครื่อง แล้วกลับมาจัดกะ</EmptyState>
      ) : (
        <div aria-busy={moving} className={cn(moving && "opacity-60")}>
          <div className="mb-4"><Button variant="secondary" loading={busy} onClick={copy}>คัดลอกกะจากสัปดาห์ก่อน</Button></div>
          <div className="-mx-5 hidden overflow-x-auto md:block">
            <table className="w-full min-w-4xl table-fixed text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-stone-600">
                  <th scope="col" className="sticky left-0 w-40 bg-white py-2.5 pl-5 pr-2 text-left font-medium">พนักงาน</th>
                  {days.map((d) => (
                    <th key={d} scope="col" className={cn("px-1 py-2.5 text-left font-medium last:pr-5", d === today && "text-brand-800")}>
                      <span className="px-2">{weekdayDate(d)}</span>
                      <span className="block px-2 text-xs font-normal">{count(d) > 0 ? `${count(d)} กะ` : "-"}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {week.staff.map((p) => (
                  <tr key={p.userId} className="align-top">
                    <th scope="row" className="sticky left-0 bg-white py-3 pl-5 pr-2 text-left font-medium text-stone-900">
                      {p.name}
                      <span className="block text-xs font-normal text-stone-600">
                        {[p.roleName, hoursText(plannedMinutes(week.shifts.filter((s) => s.userId === p.userId)))].filter(Boolean).join(" · ")}
                      </span>
                    </th>
                    {days.map((d) => <td key={d} className="px-1 py-1.5 last:pr-5">{cell(p, d)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="md:hidden">
            <Tabs label="เลือกวัน" value={day} onChange={setPicked} options={days.map((d) => ({ value: d, label: weekdayDate(d) }))} />
            <h3 className="sr-only">{fullDay(day)}</h3>
            <ul className="divide-y divide-stone-100">
              {week.staff.map((p) => (
                <li key={p.userId} className="grid grid-cols-2 gap-3 py-3">
                  <p className="pt-1.5 font-medium text-stone-900">{p.name}<span className="block text-xs font-normal text-stone-600">{p.roleName}</span></p>
                  {cell(p, day)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {open?.what === "shift" && <ShiftDialog branchId={branchId} person={open.person} day={open.day} shift={open.shift} start={last} onSaved={setLast} onClose={() => setOpen(null)} />}
      {open?.what === "entry" && <EntryDialog branchId={branchId} person={open.person} day={open.day} entry={open.entry} shift={open.shift} onClose={() => setOpen(null)} />}
    </Panel>
  );
}
