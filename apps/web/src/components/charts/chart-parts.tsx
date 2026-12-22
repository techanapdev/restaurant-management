"use client";
import { useId, useState } from "react";

export interface Datum {
  /** Short axis label ("22 ธ.ค.", "14"). */
  label: string;
  /** Full name for the tooltip and table ("จ. 22 ธ.ค. 2569", "14:00–14:59"). */
  title: string;
  value: number;
}

/** Floating readout: value first (strong), what it is second. */
export function Tooltip({ x, y, width, title, value }: { x: number; y: number; width: number; title: string; value: string }) {
  const left = Math.min(Math.max(x, 70), width - 70);
  return (
    <div
      role="presentation"
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border border-stone-200 bg-white px-3 py-2 text-left shadow-pop"
      style={{ left, top: y - 10 }}
    >
      <p className="text-sm font-semibold tabular-nums text-stone-900">{value}</p>
      <p className="text-xs text-stone-500">{title}</p>
    </div>
  );
}

/** The numbers behind a chart, one click away (and always there for screen readers). */
export function TableView({ data, valueLabel, format }: { data: Datum[]; valueLabel: string; format: (n: number) => string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="mt-2">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}
        className="text-xs font-medium text-stone-500 underline-offset-2 hover:text-stone-800 hover:underline">
        {open ? "ซ่อนตาราง" : "ดูเป็นตาราง"}
      </button>
      <div id={id} className={open ? "mt-2 max-h-64 overflow-y-auto rounded-lg border border-stone-200" : "sr-only"}>
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-stone-50 text-left text-xs text-stone-500">
            <tr><th className="px-3 py-2 font-medium">ช่วง</th><th className="px-3 py-2 text-right font-medium">{valueLabel}</th></tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.title} className="border-t border-stone-100">
                <td className="px-3 py-1.5">{d.title}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{format(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
