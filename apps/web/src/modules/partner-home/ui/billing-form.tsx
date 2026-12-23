"use client";
import { useState } from "react";
import { Button, ErrorNotice, Field, Input, Select } from "@/components/ui";
import type { BillingBody, PartnerShop } from "../schema";

export function BillingForm({ initial, busy, error, onSubmit, onCancel }: {
  initial: PartnerShop["billing"];
  busy: boolean;
  error: string | null;
  onSubmit: (body: BillingBody) => void;
  onCancel: () => void;
}) {
  const [cycle, setCycle] = useState<BillingBody["cycle"]>(initial?.cycle ?? "monthly");
  const [fee, setFee] = useState(initial ? String(initial.fee) : "");
  const [dueOn, setDueOn] = useState(initial?.dueOn ?? "");
  const amount = Number(fee);
  const ready = amount > 0 && amount <= 10_000_000 && dueOn !== "";
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ready) onSubmit({ cycle, fee: amount, dueOn }); }}>
      <p className="text-sm text-stone-600">บันทึกไว้เตือนทีมของคุณเท่านั้น ร้านไม่เห็น และระบบไม่เก็บเงินหรือล็อกร้านให้</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="รอบ">
          <Select value={cycle} onChange={(e) => setCycle(e.target.value as BillingBody["cycle"])} options={[{ value: "monthly", label: "รายเดือน" }, { value: "yearly", label: "รายปี" }]} />
        </Field>
        <Field label="ค่าบริการต่อรอบ (บาท)">
          <Input type="number" inputMode="decimal" min={0.01} step="0.01" max={10_000_000} value={fee} required onChange={(e) => setFee(e.target.value)} />
        </Field>
      </div>
      <Field label="ครบกำหนดครั้งถัดไป"><Input type="date" value={dueOn} required onChange={(e) => setDueOn(e.target.value)} /></Field>
      {error && <ErrorNotice message={error} />}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" disabled={busy} onClick={onCancel}>ยกเลิก</Button>
        <Button type="submit" loading={busy} disabled={!ready}>บันทึก</Button>
      </div>
    </form>
  );
}
