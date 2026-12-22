"use client";
import { useState } from "react";
import { Button, Dialog, Field, Input } from "@/components/ui";
import { parseBaht } from "../hooks/use-cash-count";

const TITLES = { pay_in: "นำเงินเข้าลิ้นชัก", pay_out: "นำเงินออกจากลิ้นชัก" } as const;
const HINTS = { pay_in: "เช่น แลกเหรียญ เติมเงินทอน", pay_out: "เช่น ซื้อน้ำแข็ง จ่ายค่าส่งของ" } as const;

/** Amount and reason for a pay-in or pay-out. Remounted per use (key) so it starts empty. */
export function MovementDialog({ kind, busy, onSubmit, onClose }: {
  kind: "pay_in" | "pay_out" | null;
  busy: boolean;
  onSubmit: (amount: number, reason: string) => void;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const satang = parseBaht(amount);
  const valid = satang !== null && satang > 0 && reason.trim().length > 0;
  return (
    <Dialog open={kind !== null} title={kind ? TITLES[kind] : ""} size="sm" onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>ยกเลิก</Button>
          <Button form="cash-movement" type="submit" loading={busy} disabled={!valid}>บันทึก</Button>
        </>
      }>
      <form id="cash-movement" className="space-y-4"
        onSubmit={(e) => { e.preventDefault(); if (valid) onSubmit(satang / 100, reason.trim()); }}>
        <Field label="จำนวนเงิน (บาท)">
          <Input inputMode="decimal" autoFocus placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="เหตุผล" hint={kind ? HINTS[kind] : undefined}>
          <Input maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  );
}
