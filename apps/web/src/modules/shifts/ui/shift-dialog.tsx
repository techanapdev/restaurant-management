"use client";
import { useState } from "react";
import { hoursText, plannedMinutes, shopSpan, shopTime, type PlannedShift } from "@rm/restaurant";
import { Button, Dialog, ErrorNotice, Field, Input } from "@/components/ui";
import { useSave } from "@/hooks/use-save";
import * as shiftsApi from "../api-client";
import { fullDay } from "../lib/labels";

export interface LastTimes { from: string; to: string; breakMinutes: number }

/** Plan one shift, or change it. */
export function ShiftDialog({ branchId, person, day, shift, start, onSaved, onClose }: {
  branchId: string;
  person: { userId: string; name: string };
  day: string;
  shift: PlannedShift | null;
  /** Times to start from on a new shift. */
  start: LastTimes;
  onSaved: (times: LastTimes) => void;
  onClose: () => void;
}) {
  const { save, busy, error } = useSave();
  const [form, setForm] = useState(shift
    ? { from: shopTime(shift.startsAt), to: shopTime(shift.endsAt), rest: String(shift.breakMinutes), note: shift.note }
    : { from: start.from, to: start.to, rest: String(start.breakMinutes), note: "" });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const breakMinutes = Number(form.rest || 0);
  const ready = form.from !== "" && form.to !== "" && Number.isInteger(breakMinutes);
  const span = ready ? shopSpan(day, form.from, form.to) : null;
  const paid = span && plannedMinutes([{ id: "", userId: "", day, startsAt: span.from, endsAt: span.to, breakMinutes, note: "" }]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    const body = { userId: person.userId, day, from: form.from, to: form.to, breakMinutes, note: form.note };
    if (await save("บันทึกกะแล้ว", () => (shift ? shiftsApi.updateShift(branchId, shift.id, body) : shiftsApi.addShift(branchId, body)))) {
      onSaved({ from: form.from, to: form.to, breakMinutes });
      onClose();
    }
  }
  const remove = async () => {
    if (shift && await save("ลบกะแล้ว", () => shiftsApi.deleteShift(branchId, shift.id))) onClose();
  };

  return (
    <Dialog open title={`${shift ? "แก้กะ" : "เพิ่มกะ"} ${person.name}`} description={fullDay(day)} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => void submit(e)}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="เริ่ม"><Input type="time" required value={form.from} onChange={(e) => set({ from: e.target.value })} /></Field>
          <Field label="เลิก"><Input type="time" required value={form.to} onChange={(e) => set({ to: e.target.value })} /></Field>
          <Field label="พัก (นาที)"><Input inputMode="numeric" pattern="\d{1,3}" value={form.rest} onChange={(e) => set({ rest: e.target.value.replace(/\D/g, "") })} /></Field>
        </div>
        {paid !== null && (
          <p className="text-sm text-stone-600">
            ทำงาน {hoursText(paid)}{form.to <= form.from && " เลิกวันถัดไป"}
          </p>
        )}
        <Field label="หมายเหตุ (ไม่บังคับ)"><Input maxLength={200} value={form.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        {error && <ErrorNotice message={error} />}
        <div className="flex flex-wrap justify-end gap-2">
          {shift && <Button type="button" variant="ghost" className="mr-auto text-red-700" disabled={busy} onClick={() => void remove()}>ลบกะ</Button>}
          <Button type="button" variant="secondary" onClick={onClose}>ยกเลิก</Button>
          <Button type="submit" loading={busy} disabled={!ready}>บันทึก</Button>
        </div>
      </form>
    </Dialog>
  );
}
