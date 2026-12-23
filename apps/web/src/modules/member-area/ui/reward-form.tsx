"use client";
import { useState } from "react";
import { Button, ErrorNotice, Field, Input, Select, Switch } from "@/components/ui";
import type { NewRewardBody, Reward } from "../schema";

export function RewardForm({ initial, coupons, busy, error, onSubmit, onCancel }: {
  initial?: Reward;
  coupons: ReadonlyArray<{ id: string; name: string; offer: string }>;
  busy: boolean;
  error: string | null;
  onSubmit: (body: NewRewardBody) => void;
  onCancel: () => void;
}) {
  const [promotionId, setPromotionId] = useState(initial?.promotionId ?? coupons[0]?.id ?? "");
  const [points, setPoints] = useState(initial ? String(initial.points) : "");
  const [stock, setStock] = useState(initial?.stock != null ? String(initial.stock) : "");
  const [active, setActive] = useState(initial?.active ?? true);
  const p = Number(points);
  const s = stock.trim() === "" ? null : Number(stock);
  const ok = promotionId !== "" && Number.isInteger(p) && p >= 1 && p <= 1_000_000 && (s === null || (Number.isInteger(s) && s >= 0 && s <= 1_000_000));
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ok) onSubmit({ promotionId, points: p, stock: s, active }); }}>
      <Field label="คูปองที่ได้">
        <Select value={promotionId} disabled={Boolean(initial)} onChange={(e) => setPromotionId(e.target.value)}
          options={coupons.map((c) => ({ value: c.id, label: `${c.name} (${c.offer})` }))} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="ใช้กี่แต้ม"><Input type="number" inputMode="numeric" min={1} step={1} value={points} onChange={(e) => setPoints(e.target.value)} required /></Field>
        <Field label="เหลือกี่สิทธิ์" hint="เว้นว่าง = ไม่จำกัด"><Input type="number" inputMode="numeric" min={0} step={1} value={stock} onChange={(e) => setStock(e.target.value)} /></Field>
      </div>
      <Switch label="เปิดให้แลก" checked={active} onChange={setActive} />
      {error && <ErrorNotice message={error} />}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" disabled={busy} onClick={onCancel}>ยกเลิก</Button>
        <Button type="submit" loading={busy} disabled={!ok}>บันทึก</Button>
      </div>
    </form>
  );
}
