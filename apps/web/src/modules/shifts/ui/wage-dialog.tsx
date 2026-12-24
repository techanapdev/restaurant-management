"use client";
import { useState } from "react";
import { WAGE_KIND_TH, WAGE_UNIT_TH, type WageKind } from "@rm/restaurant";
import { Button, Dialog, ErrorNotice, Field, Input, Select } from "@/components/ui";
import { useSave } from "@/hooks/use-save";
import { date, thb } from "@/lib/format";
import * as shiftsApi from "../api-client";
import type { LabourPerson } from "../schema";

const KINDS = (Object.keys(WAGE_KIND_TH) as WageKind[]).map((value) => ({ value, label: WAGE_KIND_TH[value] }));

/** What someone is paid from a day on. Days before it keep the wage they had. */
export function WageDialog({ branchId, person, today, onClose }: { branchId: string; person: LabourPerson; today: string; onClose: () => void }) {
  const { save, busy, error } = useSave();
  const [kind, setKind] = useState<WageKind>(person.wage?.kind ?? "hourly");
  const [rate, setRate] = useState("");
  // The first wage covers the month so far; a change starts today.
  const [from, setFrom] = useState(person.wage ? today : `${today.slice(0, 7)}-01`);
  const amount = Number(rate);
  const ready = /^\d+(\.\d{1,2})?$/.test(rate) && amount > 0 && from !== "";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (ready && await save("บันทึกค่าแรงแล้ว", () => shiftsApi.setWage(branchId, { userId: person.userId, kind, rate: amount, from }))) onClose();
  }
  const undo = async () => {
    if (person.wage && await save("ยกเลิกค่าแรงแล้ว", () => shiftsApi.setWage(branchId, { userId: person.userId, kind: person.wage!.kind, rate: null, from: person.wage!.from }))) onClose();
  };

  return (
    <Dialog open title={`ค่าแรง ${person.name}`} onClose={onClose}
      description={person.wage ? `ตอนนี้ ${thb(person.wage.rate)}/${WAGE_UNIT_TH[person.wage.kind]} เริ่ม ${date(person.wage.from)}` : "ยังไม่ได้ตั้ง"}>
      <form className="space-y-4" onSubmit={(e) => void submit(e)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="จ่ายแบบ"><Select options={KINDS} value={kind} onChange={(e) => setKind(e.target.value as WageKind)} /></Field>
          <Field label={`บาทต่อ${kind === "hourly" ? "ชั่วโมง" : WAGE_UNIT_TH[kind]}`}>
            <Input inputMode="decimal" required value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d.]/g, ""))} />
          </Field>
        </div>
        <Field label="เริ่มใช้" hint="วันก่อนหน้านี้ยังคิดตามค่าแรงเดิม"><Input type="date" required value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        {error && <ErrorNotice message={error} />}
        <div className="flex flex-wrap justify-end gap-2">
          {person.wage && <Button type="button" variant="ghost" className="mr-auto text-red-700" disabled={busy} onClick={() => void undo()}>ยกเลิกค่าแรงล่าสุด</Button>}
          <Button type="button" variant="secondary" onClick={onClose}>ปิด</Button>
          <Button type="submit" loading={busy} disabled={!ready}>บันทึก</Button>
        </div>
      </form>
    </Dialog>
  );
}
