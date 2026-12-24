import type { ImportStage } from "@rm/platform/imports";
import { Icon } from "@/components/ui";
import { cn } from "@/lib/cn";

const STEPS = ["เลือกไฟล์", "จับคู่", "ตรวจข้อมูล", "เจ้าของอนุมัติ", "นำเข้า"];
const AT: Record<ImportStage, number> = { files: 0, match: 1, choose: 1, check: 2, review: 2, waiting: 3, ready: 4, importing: 4, finished: 5 };

/** Where this import is, of the five steps. */
export function ImportSteps({ stage }: { stage: ImportStage }) {
  const at = AT[stage];
  return (
    <ol className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {STEPS.map((label, i) => (
        <li key={label} aria-current={i === at ? "step" : undefined}
          className={cn("flex items-center gap-1.5", i === at ? "font-semibold text-stone-900" : i < at ? "text-stone-700" : "text-stone-500")}>
          {i < at ? <Icon name="check" size={16} className="text-brand-700" /> : <span className="tabular-nums">{i + 1}.</span>}
          {label}
        </li>
      ))}
    </ol>
  );
}
