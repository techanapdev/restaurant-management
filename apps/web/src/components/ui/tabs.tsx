"use client";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";

export interface TabsProps<T extends string | null> {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  /** `dark` for the kitchen display; `themed` takes the shop's own colours (customer pages). */
  tone?: "light" | "dark" | "themed";
}

const LINE = { light: "border-stone-200", dark: "border-stone-700", themed: "border-current/15" };
const ON = { light: "border-brand-700 text-stone-900", dark: "border-white text-white", themed: "border-[var(--brand-primary)]" };
const OFF = {
  light: "border-transparent text-stone-600 hover:text-stone-900",
  dark: "border-transparent text-stone-400 hover:text-white",
  themed: "border-transparent opacity-70 hover:opacity-100",
};

/** Underlined tabs that scroll sideways (menu categories, kitchen stations, sections of a page). ←/→ moves. */
export function Tabs<T extends string | null>({ label, options, value, onChange, tone = "light" }: TabsProps<T>) {
  const list = useRef<HTMLDivElement>(null);
  const at = options.findIndex((o) => o.value === value);

  // The chosen tab is in view even when it is far along the strip (today in a week).
  useEffect(() => {
    const strip = list.current;
    const tab = strip?.querySelectorAll<HTMLElement>("[role=tab]")[at];
    if (!strip || !tab) return;
    const left = tab.offsetLeft - strip.offsetLeft;
    if (left < strip.scrollLeft || left + tab.offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = left - (strip.clientWidth - tab.offsetWidth) / 2;
  }, [at]);

  function onKey(e: React.KeyboardEvent) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step || options.length === 0) return;
    e.preventDefault();
    const next = (at + step + options.length) % options.length;
    onChange(options[next]!.value);
    list.current?.querySelectorAll<HTMLElement>("[role=tab]")[next]?.focus();
  }

  return (
    <div ref={list} role="tablist" aria-label={label} onKeyDown={onKey}
      className={cn("flex overflow-x-auto border-b [scrollbar-width:none]", LINE[tone])}>
      {options.map((o, i) => {
        const active = o.value === value;
        return (
          <button
            key={o.value ?? "__all"}
            role="tab"
            type="button"
            aria-selected={active}
            tabIndex={active || (at < 0 && i === 0) ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cn(
              "h-11 shrink-0 border-b-2 px-4 text-[0.95rem] font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600",
              active ? ON[tone] : OFF[tone],
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
