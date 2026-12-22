import { cn } from "@/lib/cn";

export interface PillTabsProps<T extends string | null> {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  tone?: "light" | "dark";
}

/** Horizontal, scrollable pill tabs (menu categories, kitchen stations, zones). */
export function PillTabs<T extends string | null>({ label, options, value, onChange, tone = "light" }: PillTabsProps<T>) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-2 overflow-x-auto pb-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value ?? "__all"}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "shrink-0 rounded-full px-4 py-2 text-sm font-medium",
              tone === "light"
                ? active ? "bg-stone-900 text-white" : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100"
                : active ? "bg-white text-stone-900" : "text-stone-300 ring-1 ring-stone-600 hover:bg-stone-800",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
