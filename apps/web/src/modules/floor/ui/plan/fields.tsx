"use client";

const INPUT = "h-9 w-full rounded-md border border-stone-300 px-2 text-sm tabular-nums";

/**
 * Inputs that commit on blur / Enter, so typing "120" is one change (one undo
 * step), not three. Remounted (by key) when the value changes from outside.
 */
export function NumberField({ label, value, unit, min, max, step = 1, onCommit }: {
  label: string;
  value: number;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  onCommit: (value: number) => void;
}) {
  const commit = (raw: string) => {
    const n = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(n) || n === value) return;
    onCommit(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n)));
  };
  return (
    <label className="block text-xs text-stone-500">
      {label}
      <span className="mt-0.5 flex items-center gap-1">
        <input
          key={value}
          type="number"
          inputMode="decimal"
          defaultValue={value}
          min={min}
          max={max}
          step={step}
          className={INPUT}
          onBlur={(e) => commit(e.currentTarget.value)}
          onKeyDown={(e) => e.key === "Enter" && commit(e.currentTarget.value)}
        />
        {unit && <span className="text-stone-500">{unit}</span>}
      </span>
    </label>
  );
}

export function TextField({ label, value, maxLength, onCommit }: {
  label: string;
  value: string;
  maxLength?: number;
  onCommit: (value: string) => void;
}) {
  const commit = (raw: string) => raw.trim() !== value && onCommit(raw.trim());
  return (
    <label className="block text-xs text-stone-500">
      {label}
      <input
        key={value}
        defaultValue={value}
        maxLength={maxLength}
        className={`${INPUT} mt-0.5`}
        onBlur={(e) => commit(e.currentTarget.value)}
        onKeyDown={(e) => e.key === "Enter" && commit(e.currentTarget.value)}
      />
    </label>
  );
}
