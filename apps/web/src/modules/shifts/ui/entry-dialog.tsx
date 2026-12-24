"use client";
import { useState } from "react";
import { shopTime, type PlannedShift, type TimeEntry } from "@rm/restaurant";
import { Button, Dialog, ErrorNotice, Field, Input } from "@/components/ui";
import { useSave } from "@/hooks/use-save";
import * as shiftsApi from "../api-client";
import { fullDay } from "../lib/labels";

/** Put in or correct the hours someone worked. Always with a reason, kept with the hours. */
export function EntryDialog({ branchId, person, day, entry, shift, onClose }: {
  branchId: string;
  person: { userId: string; name: string };
  day: string;
  entry: TimeEntry | null;
  /** The planned shift, to start from its times. */
  shift: PlannedShift | null;
  onClose: () => void;
}) {
  const { save, busy, error } = useSave();
  const [form, setForm] = useState({
    from: entry ? shopTime(entry.clockIn) : shift ? shopTime(shift.startsAt) : "",
    to: entry?.clockOut ? shopTime(entry.clockOut) : shift ? shopTime(shift.endsAt) : "",
    rest: String(entry && entry.clockOut ? entry.breakMinutes : (shift?.breakMinutes ?? 0)),
    reason: "",
  });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const ready = form.from !== "" && form.to !== "" && form.reason.trim().length >= 3;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    const body = { day, from: form.from, to: form.to, breakMinutes: Number(form.rest || 0), reason: form.reason };
    if (await save("บันทึกเวลางานแล้ว", () => (entry ? shiftsApi.updateEntry(branchId, entry.id, body) : shiftsApi.addEntry(branchId, person.userId, body)))) onClose();
  }
  const remove = async () => {
    if (entry && await save("ลบเวลางานแล้ว", () => shiftsApi.voidEntry(branchId, entry.id, form.reason))) onClose();
  };

  return (
    <Dialog open title={`${entry ? "แก้เวลางาน" : "ใส่เวลางาน"} ${person.name}`} description={fullDay(day)} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => void submit(e)}>
        {entry?.editReason && <p className="text-sm text-stone-600">แก้ล่าสุดโดย {entry.editedBy ?? "ผู้จัดการ"}: {entry.editReason}</p>}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="เข้า"><Input type="time" required value={form.from} onChange={(e) => set({ from: e.target.value })} /></Field>
          <Field label="ออก"><Input type="time" required value={form.to} onChange={(e) => set({ to: e.target.value })} /></Field>
          <Field label="พัก (นาที)"><Input inputMode="numeric" pattern="\d{1,3}" value={form.rest} onChange={(e) => set({ rest: e.target.value.replace(/\D/g, "") })} /></Field>
        </div>
        <Field label="เหตุผล" hint="เช่น ลืมลงเวลาออก"><Input required minLength={3} maxLength={200} value={form.reason} onChange={(e) => set({ reason: e.target.value })} /></Field>
        {error && <ErrorNotice message={error} />}
        <div className="flex flex-wrap justify-end gap-2">
          {entry && <Button type="button" variant="ghost" className="mr-auto text-red-700" disabled={busy || form.reason.trim().length < 3} onClick={() => void remove()}>ลบเวลานี้</Button>}
          <Button type="button" variant="secondary" onClick={onClose}>ยกเลิก</Button>
          <Button type="submit" loading={busy} disabled={!ready}>บันทึก</Button>
        </div>
      </form>
    </Dialog>
  );
}
