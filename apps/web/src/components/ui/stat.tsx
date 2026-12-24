import { cn } from "@/lib/cn";
import { Icon } from "./icon";

/** A row of headline numbers in one ruled strip (two across on phones). */
export function StatRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-px overflow-hidden rounded-xl *:last:odd:max-lg:col-span-2 border border-stone-200 bg-stone-200 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none", className)}>
      {children}
    </div>
  );
}

/** A headline number, inside a StatRow. `delta` compares with an earlier period, e.g. { value: 0.12, label: "จากเมื่อวาน" }. */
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
    <div className="flex min-w-0 flex-col bg-white px-4 py-4 sm:px-5">
      <p className="text-sm text-stone-600">{label}</p>
      <p className={cn("mt-1 text-2xl font-semibold tabular-nums", tone === "warn" ? "text-amber-700" : "text-stone-900")}>
        {value}
      </p>
      {delta && (
        <p className="mt-1 flex flex-wrap items-center gap-x-1 text-sm text-stone-500">
          <span className={cn("inline-flex items-center gap-0.5 font-medium tabular-nums", flat ? "text-stone-500" : up ? "text-emerald-700" : "text-red-700")}>
            {!flat && <Icon name={up ? "trend-up" : "trend-down"} size={14} />}
            {flat ? "±0%" : `${up ? "+" : "−"}${Math.abs(delta.value * 100).toFixed(Math.abs(delta.value) < 0.1 ? 1 : 0)}%`}
          </span>
          {delta.label}
        </p>
      )}
      {hint && <p className="mt-1 text-sm text-stone-500">{hint}</p>}
      {children && <div className="mt-3">{children}</div>}
    </div>
  );
}
