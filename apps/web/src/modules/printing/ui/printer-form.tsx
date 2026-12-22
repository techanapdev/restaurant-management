"use client";
import { useState } from "react";
import { Button } from "@/components/ui";
import type { PaperWidth, Printer } from "../schema";

const input = "mt-1 block h-11 w-full rounded-lg border border-stone-300 bg-white px-3";

/** IP, port and paper width of one LAN printer. */
export function PrinterForm({ initial, widths = [80, 58], busy, onSave, children }: {
  initial: Printer | null;
  widths?: PaperWidth[];
  busy: boolean;
  onSave: (printer: Printer) => void;
  /** Extra controls next to Save (test print, remove …). */
  children?: React.ReactNode;
}) {
  const [host, setHost] = useState(initial?.host ?? "");
  const [port, setPort] = useState(String(initial?.port ?? 9100));
  const [width, setWidth] = useState<PaperWidth>(initial?.width ?? widths[0]!);
  return (
    // Sized by its panel (half the page on wide screens), not the window.
    <div className="@container">
    <form className="grid grid-cols-[minmax(0,1fr)_6rem] items-end gap-3 @xl:grid-cols-[minmax(0,1fr)_6rem_8rem_auto]"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ host: host.trim(), port: Number(port) || 9100, width });
      }}>
      <label className="text-sm text-stone-600">IP เครื่องพิมพ์
        <input required value={host} onChange={(e) => setHost(e.target.value)} placeholder="192.168.1.50"
          inputMode="decimal" autoComplete="off" spellCheck={false} className={`${input} font-mono`} />
      </label>
      <label className="text-sm text-stone-600">พอร์ต
        <input type="number" min={1} max={65535} value={port} onChange={(e) => setPort(e.target.value)}
          inputMode="numeric" className={`${input} tabular-nums`} />
      </label>
      <label className="col-span-2 text-sm text-stone-600 @xl:col-span-1">กระดาษ
        <select value={width} onChange={(e) => setWidth(Number(e.target.value) as PaperWidth)} className={input}>
          {widths.map((w) => <option key={w} value={w}>{w} มม.</option>)}
        </select>
      </label>
      <div className="col-span-2 flex flex-wrap gap-2 @xl:col-span-1">
        <Button type="submit" disabled={busy}>บันทึก</Button>
        {children}
      </div>
    </form>
    </div>
  );
}
