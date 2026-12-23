"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "back"] as const;
type Key = (typeof KEYS)[number];

/**
 * Number pad for PIN entry, sized for fingers on a tablet. Digits typed on a
 * hardware keyboard work too. Shows dots, never the digits. Keeps the digits
 * itself (quick taps never drop one); remount with a new `key` to clear it.
 */
export function PinPad({ onSubmit, length, disabled, submitLabel = "ตกลง" }: {
  onSubmit: (pin: string) => void;
  /** Exactly this many digits; submitting waits for them all. */
  length: number;
  disabled?: boolean;
  submitLabel?: string;
}) {
  const [pin, setPin] = useState("");
  const pinRef = useRef(pin);
  useEffect(() => {
    pinRef.current = pin;
  }, [pin]);

  const press = useCallback(
    (key: Key) => {
      if (disabled) return;
      setPin((p) => (key === "clear" ? "" : key === "back" ? p.slice(0, -1) : p.length < length ? p + key : p));
    },
    [disabled, length],
  );
  const submit = useCallback(() => {
    if (!disabled && pinRef.current.length === length) onSubmit(pinRef.current);
  }, [disabled, length, onSubmit]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^\d$/.test(e.key)) press(e.key as Key);
      else if (e.key === "Backspace") press("back");
      else if (e.key === "Enter") submit();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press, submit]);

  return (
    <div className="mx-auto w-full max-w-xs space-y-5">
      <div className="flex justify-center gap-3" role="status" aria-label={`ใส่แล้ว ${pin.length} จาก ${length} หลัก`}>
        {Array.from({ length }, (_, i) => (
          <span key={i} className={cn("size-4 rounded-full ring-2 ring-stone-400", i < pin.length && "bg-stone-800 ring-stone-800")} />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            disabled={disabled}
            onClick={() => press(k)}
            aria-label={k === "back" ? "ลบตัวสุดท้าย" : k === "clear" ? "ล้าง" : k}
            className={cn(
              "h-16 touch-manipulation select-none rounded-2xl bg-white text-2xl font-medium ring-1 ring-stone-300 active:bg-stone-200 disabled:opacity-50",
              (k === "clear" || k === "back") && "text-base text-stone-600",
            )}
          >
            {k === "back" ? "⌫" : k === "clear" ? "ล้าง" : k}
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={disabled || pin.length !== length}
        onClick={submit}
        className="h-14 w-full touch-manipulation rounded-2xl bg-brand-700 text-lg font-medium text-white active:bg-brand-800 disabled:opacity-50"
      >
        {submitLabel}
      </button>
    </div>
  );
}
