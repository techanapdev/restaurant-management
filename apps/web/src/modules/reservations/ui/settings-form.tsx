"use client";
import { useState } from "react";
import { Button, ErrorNotice, Field, Input, Select, Switch, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import { WEEKDAYS, type ReservationSettings } from "../constants";

/** The branch's booking rules. Online booking stays off until switched on here. */
export function SettingsForm({ initial, busy, error, onSave }: {
  initial: ReservationSettings;
  busy: boolean;
  error: string | null;
  onSave: (s: ReservationSettings) => void;
}) {
  const [f, setF] = useState(initial);
  const set = <K extends keyof ReservationSettings>(k: K, v: ReservationSettings[K]) => setF((x) => ({ ...x, [k]: v }));
  const num = (k: "durationMinutes" | "maxParty" | "minLeadMinutes" | "maxDaysAhead" | "graceMinutes") =>
    (e: React.ChangeEvent<HTMLInputElement>) => set(k, Math.trunc(Number(e.target.value)));
  const badTimes = f.lastTime < f.openTime;

  return (
    <form className="space-y-5 p-5" onSubmit={(e) => { e.preventDefault(); if (!badTimes) onSave({ ...f, note: f.note?.trim() || null }); }}>
      <Switch label="เปิดรับจองออนไลน์" checked={f.enabled} onChange={(v) => set("enabled", v)} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="รอบแรก"><Input type="time" value={f.openTime} onChange={(e) => set("openTime", e.target.value)} required /></Field>
        <Field label="รอบสุดท้าย" error={badTimes ? "ต้องไม่ก่อนรอบแรก" : undefined}>
          <Input type="time" value={f.lastTime} onChange={(e) => set("lastTime", e.target.value)} required />
        </Field>
        <Field label="ทุก ๆ">
          <Select value={String(f.slotMinutes)} onChange={(e) => set("slotMinutes", Number(e.target.value) as 15 | 30 | 60)}
            options={[{ value: "15", label: "15 นาที" }, { value: "30", label: "30 นาที" }, { value: "60", label: "1 ชั่วโมง" }]} />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-stone-700">วันที่รับจอง</legend>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map((d) => {
            const on = f.days.includes(d.value);
            return (
              <button key={d.value} type="button" aria-pressed={on}
                onClick={() => set("days", on ? f.days.filter((x) => x !== d.value) : [...f.days, d.value].sort())}
                className={cn("size-11 rounded-full text-sm ring-1", on ? "bg-stone-900 text-white ring-stone-900" : "bg-white text-stone-600 ring-stone-200")}>
                {d.label}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="นั่งได้ต่อการจอง (นาที)" hint="กันโต๊ะไว้นานเท่านี้">
          <Input type="number" inputMode="numeric" min={30} max={360} step={15} value={f.durationMinutes} onChange={num("durationMinutes")} />
        </Field>
        <Field label="จองออนไลน์ได้สูงสุด (คน)" hint="มากกว่านี้ให้โทรจอง">
          <Input type="number" inputMode="numeric" min={1} max={50} value={f.maxParty} onChange={num("maxParty")} />
        </Field>
        <Field label="รอลูกค้าที่มาสาย (นาที)" hint="เลยนี้แล้วกด “ไม่มา” ได้">
          <Input type="number" inputMode="numeric" min={0} max={120} value={f.graceMinutes} onChange={num("graceMinutes")} />
        </Field>
        <Field label="ต้องจองล่วงหน้าอย่างน้อย (นาที)">
          <Input type="number" inputMode="numeric" min={0} max={2880} step={15} value={f.minLeadMinutes} onChange={num("minLeadMinutes")} />
        </Field>
        <Field label="จองล่วงหน้าได้ไม่เกิน (วัน)">
          <Input type="number" inputMode="numeric" min={1} max={180} value={f.maxDaysAhead} onChange={num("maxDaysAhead")} />
        </Field>
      </div>
      <Field label="ข้อความถึงลูกค้า (ไม่บังคับ)" hint="แสดงบนหน้าจอง เช่น “รอโต๊ะได้ 15 นาที”">
        <Textarea rows={2} maxLength={300} value={f.note ?? ""} onChange={(e) => set("note", e.target.value)} />
      </Field>
      {error && <ErrorNotice message={error} />}
      <div className="flex justify-end"><Button type="submit" loading={busy} disabled={badTimes || f.days.length === 0}>บันทึก</Button></div>
    </form>
  );
}
