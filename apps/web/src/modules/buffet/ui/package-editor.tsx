"use client";
import { useState } from "react";
import { Button, ErrorNotice } from "@/components/ui";
import type { BuffetAdmin, BuffetPackageBody } from "../schema";
import { NumberField, toNumber, toText } from "./number-field";

export const NEW_PACKAGE: BuffetPackageBody = {
  name: "", active: true, durationMinutes: 120, priceAdult: 0, priceChild: null, weekendPriceAdult: null, weekendPriceChild: null,
  rules: { maxItemsPerRound: null, roundMinutes: null, overtimeFeePer15Min: null, graceMinutes: null, leftoverFeePer100g: null },
  itemIds: [],
};

type Field = "durationMinutes" | "priceAdult" | "priceChild" | "weekendPriceAdult" | "weekendPriceChild";
type RuleField = keyof BuffetPackageBody["rules"];
const FIELDS: Field[] = ["durationMinutes", "priceAdult", "priceChild", "weekendPriceAdult", "weekendPriceChild"];
const RULES: RuleField[] = ["maxItemsPerRound", "roundMinutes", "overtimeFeePer15Min", "graceMinutes", "leftoverFeePer100g"];

/** A brand package: prices (weekday / weekend), time limit, rules and the dishes it includes. */
export function PackageEditor({ initial, items, onSave, onCancel }: {
  initial: BuffetPackageBody;
  items: BuffetAdmin["items"];
  onSave: (body: BuffetPackageBody) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [active, setActive] = useState(initial.active);
  const [itemIds, setItemIds] = useState(initial.itemIds);
  const [f, setF] = useState(() => Object.fromEntries(FIELDS.map((k) => [k, toText(initial[k])])) as Record<Field, string>);
  const [r, setR] = useState(() => Object.fromEntries(RULES.map((k) => [k, toText(initial.rules[k])])) as Record<RuleField, string>);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = (k: Field, label: string, placeholder?: string, step?: string) => (
    <NumberField label={label} value={f[k]} placeholder={placeholder} step={step} onChange={(v) => setF((s) => ({ ...s, [k]: v }))} />
  );
  const rule = (k: RuleField, label: string, placeholder: string, step?: string) => (
    <NumberField label={label} value={r[k]} placeholder={placeholder} step={step} onChange={(v) => setR((s) => ({ ...s, [k]: v }))} />
  );
  const int = (t: string) => (toNumber(t) === null ? null : Math.trunc(Number(t)));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave({
        name, active, itemIds,
        durationMinutes: int(f.durationMinutes),
        priceAdult: toNumber(f.priceAdult) ?? 0,
        priceChild: toNumber(f.priceChild),
        weekendPriceAdult: toNumber(f.weekendPriceAdult),
        weekendPriceChild: toNumber(f.weekendPriceChild),
        rules: {
          maxItemsPerRound: int(r.maxItemsPerRound),
          roundMinutes: int(r.roundMinutes),
          overtimeFeePer15Min: toNumber(r.overtimeFeePer15Min),
          graceMinutes: int(r.graceMinutes),
          leftoverFeePer100g: toNumber(r.leftoverFeePer100g),
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="text-sm text-stone-600">ชื่อแพ็กเกจ
          <input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)}
            className="mt-1 block h-11 w-full rounded-lg border border-stone-300 px-3" />
        </label>
        {field("durationMinutes", "เวลา (นาที)", "ไม่จำกัด", "1")}
      </div>

      <fieldset className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4">
        <legend className="mb-1 text-sm font-medium">ราคาต่อคน (บาท) · ใช้ทุกสาขา เว้นแต่สาขาตั้งเอง</legend>
        {field("priceAdult", "ผู้ใหญ่ จ-ศ")}
        {field("priceChild", "เด็ก จ-ศ", "เท่าผู้ใหญ่")}
        {field("weekendPriceAdult", "ผู้ใหญ่ ส-อา", "เท่า จ-ศ")}
        {field("weekendPriceChild", "เด็ก ส-อา", "เท่า จ-ศ")}
      </fieldset>

      <fieldset className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
        <legend className="mb-1 text-sm font-medium">กติกา (เว้นว่าง = ไม่ใช้)</legend>
        {rule("maxItemsPerRound", "สั่งผ่าน QR ได้รอบละ (จาน)", "ไม่จำกัด", "1")}
        {rule("roundMinutes", "รอบละ (นาที)", "เช่น 15", "1")}
        {rule("leftoverFeePer100g", "ค่าปรับอาหารเหลือ ต่อ 100 กรัม", "ไม่คิด")}
        {rule("overtimeFeePer15Min", "ค่าเกินเวลา ต่อคน ต่อ 15 นาที", "ไม่คิด")}
        {rule("graceMinutes", "ผ่อนผันเกินเวลา (นาที)", "0", "1")}
      </fieldset>
      <p className="-mt-2 text-xs text-stone-500">พนักงานสั่งเพิ่มจาก POS ได้เสมอ ไม่ติดลิมิตรอบ</p>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">เมนูที่รวมในบุฟเฟต์ ({itemIds.length})</legend>
        <div className="grid max-h-56 gap-1 overflow-y-auto rounded-lg p-2 ring-1 ring-stone-200 sm:grid-cols-2">
          {items.map((it) => (
            <label key={it.id} className="flex min-h-9 items-center gap-2 text-sm pointer-coarse:min-h-11">
              <input type="checkbox" checked={itemIds.includes(it.id)} className="size-4 accent-amber-700"
                onChange={(e) => setItemIds((ids) => (e.target.checked ? [...ids, it.id] : ids.filter((x) => x !== it.id)))} />
              <span>{it.name}</span>
              {it.category && <span className="text-xs text-stone-400">{it.category}</span>}
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-5 accent-amber-700" />
        เปิดขาย
      </label>
      {error && <ErrorNotice message={error} />}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึก"}</Button>
        <Button variant="ghost" onClick={onCancel}>ยกเลิก</Button>
      </div>
    </form>
  );
}
