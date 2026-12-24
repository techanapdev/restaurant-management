import { hoursText } from "@rm/restaurant";
import { Icon } from "@/components/ui";
import { time } from "@/lib/format";
import type { ClockResult as Result } from "../schema";

/** What the clock just wrote down, large enough to read at arm's length. */
export function ClockResult({ result, name }: { result: Result; name?: string }) {
  const isIn = result.status === "in";
  return (
    <div role="status" className="text-center">
      <Icon name="check-circle" size={40} className="mx-auto text-brand-700" />
      {name && <p className="mt-2 text-lg font-medium text-stone-900">{name}</p>}
      <p className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">
        {isIn ? `เข้างาน ${time(result.clockIn)} น.` : `ออกงาน ${time(result.clockOut ?? result.clockIn)} น.`}
      </p>
      {!isIn && <p className="mt-1 text-stone-600">เข้า {time(result.clockIn)} น. ทำงาน {hoursText(result.minutes)}</p>}
      {result.missed && <p className="mt-2 text-sm text-amber-800">ครั้งก่อนไม่ได้ลงเวลาออก บอกผู้จัดการให้ใส่เวลาให้</p>}
    </div>
  );
}
