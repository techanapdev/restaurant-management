import { Icon } from "@/components/ui";
import type { ReadinessCheck } from "../schema";

/** Ready-to-open checklist. Presentational. */
export function ReadinessChecklist({ checks }: { checks: ReadinessCheck[] }) {
  return (
    <ul className="space-y-1.5">
      {checks.map((c) => (
        <li key={c.key} className="flex items-center gap-2 text-sm">
          <span aria-hidden className={c.ok ? "grid size-5 place-items-center rounded-full bg-emerald-600 text-white" : "size-5 rounded-full border-2 border-stone-300"}>{c.ok && <Icon name="check" size={12} />}</span>
          <span className={c.ok ? "text-stone-600" : "font-medium text-stone-900"}>{c.label}</span>
          <span className="sr-only">{c.ok ? "พร้อม" : "ยังไม่พร้อม"}</span>
        </li>
      ))}
    </ul>
  );
}
