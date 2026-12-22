"use client";
import { useId } from "react";
import { cn } from "@/lib/cn";

/** On/off setting that applies immediately (not part of a form submit). */
export function Switch({ label, checked, onChange, disabled, className }: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-6 w-10 shrink-0 rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:opacity-50",
          checked ? "bg-brand-700" : "bg-stone-300",
        )}
      >
        <span aria-hidden className={cn("absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-card transition-transform duration-150", checked && "translate-x-4")} />
      </button>
      <label htmlFor={id} className="cursor-pointer select-none text-sm text-stone-700">{label}</label>
    </span>
  );
}
