export interface StepperProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
}

/** − value + control for small whole numbers (quantities, guests). */
export function Stepper({ label, value, min = 0, max = 99, onChange }: StepperProps) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, v)));
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <button type="button" aria-label={`ลด${label}`} disabled={value <= min} onClick={() => set(value - 1)}
        className="grid size-9 place-items-center pointer-coarse:size-11 rounded-lg bg-stone-100 text-lg hover:bg-stone-200 disabled:opacity-40">−</button>
      <span className="w-8 text-center text-lg tabular-nums" aria-live="polite">{value}</span>
      <button type="button" aria-label={`เพิ่ม${label}`} disabled={value >= max} onClick={() => set(value + 1)}
        className="grid size-9 place-items-center pointer-coarse:size-11 rounded-lg bg-stone-100 text-lg hover:bg-stone-200 disabled:opacity-40">+</button>
    </div>
  );
}
