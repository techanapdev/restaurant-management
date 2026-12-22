import { cn } from "@/lib/cn";

/**
 * Ranked horizontal bars (best-sellers, branch comparison). The value sits at the bar's
 * tip; an optional `detail` is the secondary line under the name. No hover needed: every
 * number is printed.
 */
export function BarList({ items, format, emptyText = "ยังไม่มีข้อมูล" }: {
  items: Array<{ key: string; label: React.ReactNode; value: number; detail?: React.ReactNode }>;
  format: (n: number) => string;
  emptyText?: string;
}) {
  if (items.length === 0) return <p className="py-6 text-center text-sm text-stone-500">{emptyText}</p>;
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ol className="space-y-3.5">
      {items.map((item, idx) => (
        <li key={item.key} className="grid grid-cols-[1.25rem_1fr_auto] items-baseline gap-x-2.5 text-sm">
          <span className="text-xs tabular-nums text-stone-400">{idx + 1}</span>
          <div className="min-w-0">
            <div className="truncate text-stone-800">{item.label}</div>
            {item.detail && <div className="truncate text-xs text-stone-500">{item.detail}</div>}
          </div>
          <span className="font-medium tabular-nums text-stone-900">{format(item.value)}</span>
          <span aria-hidden className="col-start-2 col-end-4 mt-1.5 block h-2">
            <span
              className={cn("block h-full rounded-r-[4px]", idx === 0 ? "bg-brand-600" : "bg-brand-200")}
              style={{ width: `${Math.max(1.5, (item.value / max) * 100)}%` }}
            />
          </span>
        </li>
      ))}
    </ol>
  );
}
