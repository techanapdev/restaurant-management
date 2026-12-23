"use client";
import { useState } from "react";
import { Button, ErrorNotice, Field, Input, Select, Textarea } from "@/components/ui";
import type { Tier, TierBody } from "../schema";

export function TierForm({ initial, first, coupons, busy, error, onSubmit, onCancel, onNewCoupon }: {
  initial?: Tier;
  /** The shop's first level: suggest it is where everyone starts. */
  first: boolean;
  coupons: ReadonlyArray<{ id: string; name: string; offer: string }>;
  busy: boolean;
  error: string | null;
  onSubmit: (body: TierBody) => void;
  onCancel: () => void;
  onNewCoupon: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [spend, setSpend] = useState(initial ? String(initial.minSpend) : first ? "0" : "");
  const [times, setTimes] = useState(String(initial?.multiplier ?? 1));
  const [perks, setPerks] = useState(initial?.perks ?? "");
  const [birthday, setBirthday] = useState(initial?.birthdayPromotionId ?? "");
  const s = Number(spend);
  const m = Number(times);
  const spendOk = spend.trim() !== "" && s >= 0 && s <= 100_000_000;
  const timesOk = m >= 1 && m <= 5;
  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      if (name.trim() && spendOk && timesOk) onSubmit({ name: name.trim(), minSpend: s, multiplier: m, perks: perks.trim() || null, birthdayPromotionId: birthday || null });
    }}>
      <Field label="ชื่อระดับ" hint="ลูกค้าเห็นชื่อนี้ เช่น Silver หรือ ขาประจำ"><Input value={name} maxLength={30} required onChange={(e) => setName(e.target.value)} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="ยอดที่ต้องถึง (บาท)" hint="ยอดจ่ายใน 12 เดือน ใส่ 0 = สมาชิกทุกคน">
          <Input type="number" inputMode="decimal" min={0} step="0.01" value={spend} required onChange={(e) => setSpend(e.target.value)} />
        </Field>
        <Field label="แต้มคูณ" hint="1 = ได้แต้มปกติ" error={times && !timesOk ? "ใส่ได้ 1 ถึง 5" : undefined}>
          <Input type="number" inputMode="decimal" min={1} max={5} step="0.01" value={times} required onChange={(e) => setTimes(e.target.value)} />
        </Field>
      </div>
      <Field label="คูปองวันเกิด" hint="ได้ปีละ 1 ใบเมื่อเปิดหน้าสมาชิกในเดือนเกิด ใช้ได้ถึงสิ้นเดือน">
        <Select value={birthday} onChange={(e) => setBirthday(e.target.value)}
          options={[{ value: "", label: "ไม่มี" }, ...coupons.map((c) => ({ value: c.id, label: `${c.name} (${c.offer})` }))]} />
      </Field>
      {coupons.length === 0 && <p className="text-sm text-stone-500">ยังไม่มีคูปอง <button type="button" className="min-h-11 underline underline-offset-2" onClick={onNewCoupon}>สร้างคูปอง</button></p>}
      <Field label="สิทธิ์อื่น (ไม่บังคับ)" hint="ข้อความที่ลูกค้าเห็น พนักงานเป็นคนให้เอง"><Textarea rows={3} maxLength={300} value={perks} onChange={(e) => setPerks(e.target.value)} /></Field>
      {error && <ErrorNotice message={error} />}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" disabled={busy} onClick={onCancel}>ยกเลิก</Button>
        <Button type="submit" loading={busy} disabled={!name.trim() || !spendOk || !timesOk}>บันทึก</Button>
      </div>
    </form>
  );
}
