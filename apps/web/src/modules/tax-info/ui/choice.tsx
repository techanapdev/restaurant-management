import { cn } from "@/lib/cn";

/** One option of a radio group, big enough to tap. */
export function Choice({ name, checked, disabled, onSelect, label, hint }: {
  name: string;
  checked: boolean;
  disabled?: boolean;
  onSelect: () => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className={cn("flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-sm", checked ? "border-brand-600 bg-brand-50" : "border-stone-200", disabled && "cursor-default opacity-60")}>
      <input type="radio" name={name} checked={checked} disabled={disabled} onChange={onSelect} className="mt-0.5 size-4 accent-brand-700" />
      <span><span className="font-medium text-stone-900">{label}</span>{hint && <span className="block text-stone-600">{hint}</span>}</span>
    </label>
  );
}
