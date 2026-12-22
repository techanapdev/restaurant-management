"use client";
import { useState } from "react";
import { Button } from "@/components/ui";
import type { PresetBody } from "../schema";

const input = "mt-1 block h-11 w-full rounded-lg border border-stone-300 bg-white px-3";

/** One preset button: name, percent or baht, value. */
export function PresetForm({ initial, busy, submitLabel, onSave, children }: {
  initial?: PresetBody;
  busy: boolean;
  submitLabel: string;
  onSave: (body: PresetBody) => void;
  children?: React.ReactNode;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [kind, setKind] = useState<PresetBody["kind"]>(initial?.kind ?? "percent");
  const [value, setValue] = useState(initial ? String(initial.value) : "");
  const n = Number(value);
  const ok = name.trim() !== "" && n > 0 && (kind === "amount" || n <= 100);
  return (
    <div className="@container">
      <form className="grid grid-cols-2 items-end gap-3 @lg:grid-cols-[minmax(0,1fr)_8rem_7rem_auto]"
        onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ name: name.trim(), kind, value: n, active: initial?.active ?? true, sort: initial?.sort ?? 0 }); }}>
        <label className="col-span-2 text-sm text-stone-600 @lg:col-span-1">ชื่อปุ่ม
          <input required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น ลด 10%, พนักงาน" className={input} />
        </label>
        <label className="text-sm text-stone-600">แบบ
          <select value={kind} onChange={(e) => setKind(e.target.value as PresetBody["kind"])} className={input}>
            <option value="percent">% ของยอด</option>
            <option value="amount">บาท</option>
          </select>
        </label>
        <label className="text-sm text-stone-600">{kind === "percent" ? "เปอร์เซ็นต์" : "บาท"}
          <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ""))}
            className={`${input} text-right tabular-nums`} />
        </label>
        <div className="col-span-2 flex flex-wrap gap-2 @lg:col-span-1">
          <Button type="submit" disabled={busy || !ok}>{submitLabel}</Button>
          {children}
        </div>
      </form>
    </div>
  );
}
