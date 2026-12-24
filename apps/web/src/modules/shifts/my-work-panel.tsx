"use client";
import { useState } from "react";
import { hoursText } from "@rm/restaurant";
import { Badge, Button, EmptyState, ErrorNotice, Panel } from "@/components/ui";
import { useSave } from "@/hooks/use-save";
import { date, time } from "@/lib/format";
import { clockMe } from "./api-client";
import type { ClockResult as Result, MyWork } from "./schema";
import { ClockResult } from "./ui/clock-result";
import { ComingShifts } from "./ui/coming-shifts";

/** The signed-in person's coming shifts and the hours written down for them. */
export function MyWorkPanel({ work, canClock }: { work: MyWork; /** On a device registered to a shop. */ canClock: boolean }) {
  const { save, busy, error } = useSave();
  const [result, setResult] = useState<Result | null>(null);
  const working = work.entries.find((e) => e.clockOut === null && !e.missedOut);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title="กะของฉัน" description="2 สัปดาห์ข้างหน้า"><ComingShifts shifts={work.shifts} /></Panel>
      <Panel title="เวลางานของฉัน" description="31 วันล่าสุด ไม่ตรงให้บอกผู้จัดการ"
        action={canClock && <Button loading={busy} onClick={() => void save("ลงเวลาแล้ว", async () => setResult(await clockMe()))}>{working ? "ลงเวลาออก" : "ลงเวลาเข้า"}</Button>}>
        {error && <div className="mb-4"><ErrorNotice message={error} /></div>}
        {result && <div className="mb-4"><ClockResult result={result} /></div>}
        {work.entries.length === 0 ? <EmptyState icon="clock" title="ยังไม่มีเวลางาน">ลงเวลาได้ที่หน้า PIN ของเครื่องร้าน</EmptyState> : (
          <ul className="divide-y divide-stone-100 text-sm">
            {work.entries.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5">
                <span className="text-stone-900">{date(e.clockIn)}</span>
                <span className="tabular-nums text-stone-900">{time(e.clockIn)}–{e.clockOut ? time(e.clockOut) : e.missedOut ? "?" : "ตอนนี้"}</span>
                <span className="flex w-full items-center justify-between text-stone-600">
                  {e.branch}{e.edited && " · ผู้จัดการแก้ให้"}
                  {e.missedOut ? <Badge tone="warn">ลืมลงเวลาออก</Badge> : <span className="tabular-nums">{hoursText(e.minutes)}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
