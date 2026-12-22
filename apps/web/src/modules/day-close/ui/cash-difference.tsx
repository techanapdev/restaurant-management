import { type Satang, cashStatus } from "@rm/restaurant";
import { cn } from "@/lib/cn";
import { thb } from "@/lib/format";

const TONE = {
  exact: "border-emerald-200 bg-emerald-50 text-emerald-800",
  short: "border-red-200 bg-red-50 text-red-800",
  over: "border-amber-200 bg-amber-50 text-amber-800",
} as const;
const LABEL = { exact: "เงินตรง", short: "เงินขาด", over: "เงินเกิน" } as const;

/** Expected vs counted, with the difference coloured: exact, short or over. */
export function CashDifference({ expected, counted, difference }: { expected: Satang; counted: Satang | null; difference: Satang | null }) {
  const status = difference === null ? null : cashStatus(difference);
  return (
    <div className="grid grid-cols-3 gap-2 text-center">
      <div className="rounded-lg border border-stone-200 p-3">
        <p className="text-xs text-stone-500">ควรมี</p>
        <p className="mt-1 font-semibold tabular-nums">{thb(expected / 100)}</p>
      </div>
      <div className="rounded-lg border border-stone-200 p-3">
        <p className="text-xs text-stone-500">นับได้</p>
        <p className="mt-1 font-semibold tabular-nums">{counted === null ? "-" : thb(counted / 100)}</p>
      </div>
      <div className={cn("rounded-lg border p-3", status ? TONE[status] : "border-stone-200")} aria-live="polite">
        <p className="text-xs">{status ? LABEL[status] : "ส่วนต่าง"}</p>
        <p className="mt-1 font-semibold tabular-nums">
          {difference === null ? "-" : `${difference > 0 ? "+" : ""}${thb(difference / 100)}`}
        </p>
      </div>
    </div>
  );
}
