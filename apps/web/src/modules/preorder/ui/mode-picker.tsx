import { cn } from "@/lib/cn";
import { MODE_LABEL, type PreorderMode } from "../constants";

/** Collect it or have it delivered; prices may follow. */
export function ModePicker({ modes, value, onChange }: { modes: readonly PreorderMode[]; value: PreorderMode; onChange: (mode: PreorderMode) => void }) {
  return (
    <div role="group" aria-label="วิธีรับอาหาร" className="grid grid-cols-2 gap-2">
      {modes.map((m) => (
        <button key={m} type="button" aria-pressed={m === value} onClick={() => onChange(m)}
          className={cn("h-11 rounded-[var(--brand-radius)] border font-medium",
            m === value ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]" : "border-current/20")}>
          {MODE_LABEL[m]}
        </button>
      ))}
    </div>
  );
}
