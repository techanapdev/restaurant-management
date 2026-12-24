"use client";
import { useState } from "react";
import { DELIVERY_APPS, type DeliveryApp, type DeliveryRates } from "@rm/restaurant";
import { Button, ErrorNotice, Input, Panel } from "@/components/ui";
import { useSave } from "@/hooks/use-save";
import { saveApps } from "./api-client";

/** Which apps the branch takes, and what each keeps. */
export function DeliveryAppsForm({ branchId, rates }: { branchId: string; rates: DeliveryRates }) {
  const { save, busy, error } = useSave();
  // Text while typing; an app without an entry is off.
  const [text, setText] = useState<Partial<Record<DeliveryApp, string>>>(
    () => Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, String(v)])));
  const chosen = DELIVERY_APPS.flatMap(({ key }) => (text[key] === undefined ? [] : [[key, Number(text[key] || 0)] as const]));
  const ok = chosen.every(([, rate]) => rate >= 0 && rate <= 100);

  return (
    <Panel title="แอปที่สาขานี้รับ" description="พนักงานเลือกแอปและใส่เลขออร์เดอร์เองตอนคีย์ใน POS แบบเดลิเวอรี">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        if (ok) void save("บันทึกแล้ว", () => saveApps(branchId, { rates: Object.fromEntries(chosen) }));
      }}>
        <ul className="divide-y divide-stone-100">
          {DELIVERY_APPS.map(({ key, name }) => {
            const on = text[key] !== undefined;
            return (
              <li key={key} className="flex min-h-15 items-center justify-between gap-4 py-2">
                <label className="flex min-h-11 flex-1 items-center gap-3 text-stone-900">
                  <input type="checkbox" className="size-5 shrink-0 accent-brand-700" checked={on}
                    onChange={(e) => setText({ ...text, [key]: e.target.checked ? "" : undefined })} />{name}
                </label>
                {on && (
                  <span className="flex items-center gap-2 text-sm text-stone-600">GP
                    <Input inputMode="decimal" aria-label={`GP ของ ${name} (เปอร์เซ็นต์)`} placeholder="0" className="w-20 text-right tabular-nums"
                      value={text[key]} onChange={(e) => setText({ ...text, [key]: e.target.value.replace(/[^\d.]/g, "") })} />%
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        {!ok && <p className="text-sm text-red-700">GP ต้องอยู่ระหว่าง 0 ถึง 100</p>}
        {error && <ErrorNotice message={error} />}
        <Button type="submit" loading={busy} disabled={!ok}>บันทึก</Button>
      </form>
    </Panel>
  );
}
