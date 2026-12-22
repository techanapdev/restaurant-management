"use client";

/**
 * Number input where empty means "not set" (null). Keeps what was typed as
 * text so a half-typed "12." isn't rewritten under the user's finger.
 */
export function NumberField({ label, value, onChange, placeholder, step = "0.01", className }: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  placeholder?: string;
  step?: string;
  className?: string;
}) {
  return (
    <label className={`text-sm text-stone-600 ${className ?? ""}`}>{label}
      <input type="number" inputMode="decimal" min={0} step={step} value={value} placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 block h-11 w-full rounded-lg border border-stone-300 bg-white px-3 text-right tabular-nums" />
    </label>
  );
}

export const toText = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));
export const toNumber = (t: string) => (t.trim() === "" ? null : Number(t));
