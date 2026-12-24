import { cn } from "@/lib/cn";

const DAYS = ["จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส.", "อา."];

/** Which days of the week, as ISO numbers (1 = Monday). */
export function WeekdayPicker({ label, value, onChange }: { label: string; value: number[]; onChange: (days: number[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-stone-700">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {DAYS.map((name, i) => {
          const day = i + 1;
          const on = value.includes(day);
          return (
            <button key={day} type="button" aria-pressed={on}
              onClick={() => onChange(on ? value.filter((x) => x !== day) : [...value, day].sort())}
              className={cn("size-11 rounded-lg text-sm ring-1", on ? "bg-stone-900 text-white ring-stone-900" : "bg-white text-stone-600 ring-stone-200")}>
              {name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
