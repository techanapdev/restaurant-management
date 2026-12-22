import { cn } from "@/lib/cn";
import { Card } from "./card";
import { Icon } from "./icon";

/** A headline number. `delta` compares with an earlier period, e.g. { value: 0.12, label: "จากเมื่อวาน" }. */
export function Stat({ label, value, hint, tone = "default", delta, children }: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: "default" | "warn";
  delta?: { value: number; label: string } | null;
  /** Optional small visual under the number (a sparkline). */
  children?: React.ReactNode;
}) {
  const up = delta && delta.value > 0;
  const flat = !delta || Math.abs(delta.value) < 0.005;
  return (
    <Card className="flex flex-col p-5">
      <p className="text-sm font-medium text-stone-500">{label}</p>
      <p className={cn("mt-1.5 text-[1.75rem] font-semibold leading-none tracking-tight tabular-nums", tone === "warn" ? "text-amber-700" : "text-stone-900")}>
        {value}
      </p>
      {delta && (
        <p className="mt-2 flex items-center gap-1 text-xs text-stone-500">
          <span className={cn("inline-flex items-center gap-0.5 font-medium tabular-nums", flat ? "text-stone-500" : up ? "text-emerald-700" : "text-red-700")}>
            {!flat && <Icon name={up ? "trend-up" : "trend-down"} size={14} />}
            {flat ? "±0%" : `${up ? "+" : "−"}${Math.abs(delta.value * 100).toFixed(Math.abs(delta.value) < 0.1 ? 1 : 0)}%`}
          </span>
          {delta.label}
        </p>
      )}
      {hint && <p className="mt-2 text-xs text-stone-400">{hint}</p>}
      {children && <div className="mt-3">{children}</div>}
    </Card>
  );
}
