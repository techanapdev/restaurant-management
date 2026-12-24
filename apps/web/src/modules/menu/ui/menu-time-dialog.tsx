"use client";
import { useState } from "react";
import { WeekdayPicker } from "@/components/weekday-picker";
import { Button, Dialog, ErrorNotice, Field, Input } from "@/components/ui";
import { useSave } from "@/hooks/use-save";
import * as menuApi from "../api-client";
import type { MenuEditorData, MenuTime, MenuTimeBody } from "../schema";

const NEW: MenuTimeBody = { name: "", days: [1, 2, 3, 4, 5, 6, 7], start: "06:00", end: "11:00", categoryIds: [], itemIds: [] };

/** One time of day: its days and hours, and the categories or dishes sold only then. */
export function MenuTimeDialog({ tenantId, time, data, onClose }: {
  tenantId: string;
  time: MenuTime | null;
  data: Pick<MenuEditorData, "categories" | "items">;
  onClose: () => void;
}) {
  const { save, busy, error } = useSave();
  const [form, setForm] = useState<MenuTimeBody>(time ?? NEW);
  const [allDay, setAllDay] = useState(time !== null && time.start === "00:00" && time.end === "00:00");
  const [search, setSearch] = useState("");
  const set = (patch: Partial<MenuTimeBody>) => setForm((f) => ({ ...f, ...patch }));
  const toggle = (key: "categoryIds" | "itemIds", id: string, on: boolean) => set({ [key]: on ? [...form[key], id] : form[key].filter((x) => x !== id) });

  const wanted = search.trim().toLowerCase();
  // Chosen dishes first, so they are found without searching.
  const dishes = data.items.filter((i) => i.name.toLowerCase().includes(wanted))
    .sort((a, b) => Number(time?.itemIds.includes(b.id) ?? false) - Number(time?.itemIds.includes(a.id) ?? false));
  const covered = form.categoryIds.length + form.itemIds.length;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = { name: form.name, days: form.days, categoryIds: form.categoryIds, itemIds: form.itemIds, ...(allDay ? { start: "00:00", end: "00:00" } : { start: form.start, end: form.end }) };
    if (await save("บันทึกแล้ว", () => menuApi.saveMenuTime(tenantId, time?.id ?? null, body))) onClose();
  }

  return (
    <Dialog open size="lg" title={time ? `แก้ ${time.name}` : "เพิ่มช่วงเวลา"} onClose={onClose}>
      <form className="space-y-5" onSubmit={(e) => void submit(e)}>
        <Field label="ชื่อ"><Input required maxLength={60} placeholder="เช่น อาหารเช้า" value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <WeekdayPicker label="วันที่ขาย" value={form.days} onChange={(days) => set({ days })} />
        <div>
          <label className="mb-2 flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
            <input type="checkbox" className="size-5 accent-brand-700" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />ทั้งวัน
          </label>
          {!allDay && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="เริ่มขาย"><Input type="time" required value={form.start} onChange={(e) => set({ start: e.target.value })} /></Field>
              <Field label="เลิกขาย" hint={form.end !== "" && form.end <= form.start ? "ของวันถัดไป" : undefined}><Input type="time" required value={form.end} onChange={(e) => set({ end: e.target.value })} /></Field>
            </div>
          )}
        </div>
        {data.categories.length > 0 && (
          <fieldset>
            <legend className="mb-1 text-sm font-medium text-stone-700">ทั้งหมวด</legend>
            <div className="grid sm:grid-cols-2">
              {data.categories.map((c) => <Tick key={c.id} label={c.name} checked={form.categoryIds.includes(c.id)} onChange={(on) => toggle("categoryIds", c.id, on)} />)}
            </div>
          </fieldset>
        )}
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-stone-700">เฉพาะบางเมนู{form.itemIds.length > 0 && ` (${form.itemIds.length})`}</legend>
          <Input type="search" aria-label="ค้นหาเมนู" placeholder="ค้นหาเมนู" value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="mt-2 grid max-h-52 overflow-y-auto sm:grid-cols-2">
            {dishes.map((i) => <Tick key={i.id} label={i.name} checked={form.itemIds.includes(i.id)} onChange={(on) => toggle("itemIds", i.id, on)} />)}
            {dishes.length === 0 && <p className="py-3 text-sm text-stone-500">ไม่พบเมนูนี้</p>}
          </div>
        </fieldset>
        {error && <ErrorNotice message={error} />}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>ยกเลิก</Button>
          <Button type="submit" loading={busy} disabled={covered === 0 || form.days.length === 0}>บันทึก</Button>
        </div>
      </form>
    </Dialog>
  );
}

function Tick({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
      <input type="checkbox" className="size-5 shrink-0 accent-brand-700" checked={checked} onChange={(e) => onChange(e.target.checked)} />{label}
    </label>
  );
}
