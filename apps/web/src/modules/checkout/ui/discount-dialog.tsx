"use client";
import { useState } from "react";
import { Button, Dialog } from "@/components/ui";
import { thb } from "@/lib/format";
import type { DiscountBody } from "../schema";

export interface DiscountDialogProps {
  subtotal: number;
  current: { amount: number; reason: string | null };
  busy: boolean;
  onClose: () => void;
  onSave: (body: DiscountBody) => void;
}

/** Discount in baht or percent of the subtotal. Needs a manager; the server checks. */
export function DiscountDialog({ subtotal, current, busy, onClose, onSave }: DiscountDialogProps) {
  const [mode, setMode] = useState<"baht" | "percent">("baht");
  const [value, setValue] = useState(current.amount ? String(current.amount) : "");
  const [reason, setReason] = useState(current.reason ?? "");
  const n = Number(value || 0);
  const amount = Math.round((mode === "percent" ? (subtotal * n) / 100 : n) * 100) / 100;
  const valid = Number.isFinite(amount) && amount >= 0 && amount <= subtotal && (amount === 0 || reason.trim() !== "");

  return (
    <Dialog open title="ส่วนลดท้ายบิล" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (valid) onSave({ amount, reason }); }}>
        <div className="flex gap-2">
          <Button size="sm" variant={mode === "baht" ? "primary" : "secondary"} onClick={() => setMode("baht")}>บาท</Button>
          <Button size="sm" variant={mode === "percent" ? "primary" : "secondary"} onClick={() => setMode("percent")}>%</Button>
        </div>
        <label className="block">
          <span className="text-sm text-stone-600">{mode === "baht" ? "จำนวนเงิน" : "เปอร์เซ็นต์"}</span>
          <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ""))}
            className="mt-1 h-11 w-full rounded-lg border border-stone-300 px-3 text-lg tabular-nums" />
        </label>
        <label className="block">
          <span className="text-sm text-stone-600">เหตุผล</span>
          <input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="เช่น ลูกค้าประจำ"
            className="mt-1 h-11 w-full rounded-lg border border-stone-300 px-3" />
        </label>
        <p className="text-sm text-stone-600">ส่วนลด {thb(amount)} จากยอด {thb(subtotal)}</p>
        <Button type="submit" size="lg" className="w-full" disabled={!valid || busy}>บันทึกส่วนลด</Button>
      </form>
    </Dialog>
  );
}
