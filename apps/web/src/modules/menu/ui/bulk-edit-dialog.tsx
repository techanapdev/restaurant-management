"use client";
import { useState } from "react";
import { applyPriceRule, baht, toBaht, type PriceRule } from "@rm/restaurant";
import { Button, Dialog, ErrorNotice, Field, Input, Select, Tabs } from "@/components/ui";
import { useSave } from "@/hooks/use-save";
import { thb } from "@/lib/format";
import * as menuApi from "../api-client";
import type { BulkEditBody, MenuEditorData, MenuEditorItem } from "../schema";

type What = "price" | "category" | "station" | "active";
type Change = "up" | "down" | "set";
type Unit = "percent" | "baht";

const TARGETS: Array<{ value: PriceRule["target"]; label: string }> = [
  { value: "all", label: "ทุกช่องทาง" }, { value: "dineIn", label: "ทานที่ร้าน" }, { value: "takeaway", label: "กลับบ้าน" }, { value: "delivery", label: "เดลิเวอรี" },
];
const ROUND = [{ value: "0", label: "ไม่ปัด" }, { value: "1", label: "1 บาท" }, { value: "5", label: "5 บาท" }, { value: "10", label: "10 บาท" }];
const CHANNELS = [["dineIn", "ทานที่ร้าน"], ["takeaway", "กลับบ้าน"], ["delivery", "เดลิเวอรี"]] as const;

const pricesOf = (i: MenuEditorItem) => ({
  dineIn: baht(i.price), takeaway: i.takeawayPrice === null ? null : baht(i.takeawayPrice), delivery: i.deliveryPrice === null ? null : baht(i.deliveryPrice),
});
const bahtOrNull = (v: number | null | undefined) => (v == null ? null : toBaht(v));

/** Change one thing on every chosen dish; prices are shown before and after, and saved exactly as shown. */
export function BulkEditDialog({ tenantId, items, data, onSaved, onClose }: {
  tenantId: string;
  items: MenuEditorItem[];
  data: Pick<MenuEditorData, "categories" | "stations">;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { save, busy, error, clear } = useSave();
  const [what, setWhat] = useState<What>("price");
  const [price, setPrice] = useState({ target: "all" as PriceRule["target"], change: "up" as Change, unit: "percent" as Unit, amount: "", roundTo: "1" });
  const [categoryId, setCategoryId] = useState("");
  const [station, setStation] = useState("");
  const [active, setActive] = useState<"on" | "off">("off");
  const set = (patch: Partial<typeof price>) => setPrice((p) => ({ ...p, ...patch }));

  const percent = price.change !== "set" && price.unit === "percent";
  const amount = Number(price.amount);
  const valid = price.amount !== "" && Number.isFinite(amount) && amount >= 0 && (price.change === "set" || amount > 0) && amount <= (percent ? 500 : 100_000);
  const rule: PriceRule | null = valid ? {
    target: price.target, how: price.change === "set" ? "set" : price.unit === "percent" ? "percent" : "amount",
    value: (percent ? amount : baht(amount)) * (price.change === "down" ? -1 : 1), roundTo: Number(price.roundTo) as PriceRule["roundTo"],
  } : null;
  const rows = items.map((item) => {
    const before = pricesOf(item);
    const after = rule ? applyPriceRule(before, rule) : before;
    return { item, before, after, changes: CHANNELS.filter(([key]) => after[key] !== before[key]) };
  });
  const changing = rows.filter((r) => r.changes.length > 0);
  const tooHigh = changing.some((r) => CHANNELS.some(([key]) => (r.after[key] ?? 0) > baht(100_000)));
  const free = changing.filter((r) => CHANNELS.some(([key]) => r.after[key] === 0 && r.before[key] !== 0)).length;
  const branchPriced = changing.filter((r) => r.item.branchPrice).length;
  const count = what === "price" ? changing.length : items.length;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const ref = (i: MenuEditorItem) => ({ id: i.id, updatedAt: i.updatedAt });
    const body: BulkEditBody = what === "price"
      ? { items: changing.map(({ item, after }) => ({ ...ref(item), price: toBaht(after.dineIn), takeawayPrice: bahtOrNull(after.takeaway), deliveryPrice: bahtOrNull(after.delivery) })) }
      : { items: items.map(ref), set: what === "category" ? { categoryId: categoryId || null } : what === "station" ? { stationKey: station || null } : { active: active === "on" } };
    if (await save(`แก้ ${count} เมนูแล้ว`, () => menuApi.bulkEditMenu(tenantId, body))) {
      onSaved();
      onClose();
    }
  }

  return (
    <Dialog open size="lg" title={`แก้ ${items.length} เมนูพร้อมกัน`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => void submit(e)}>
        <Tabs<What> label="แก้อะไร" value={what} onChange={(v) => { setWhat(v); clear(); }}
          options={[{ value: "price", label: "ราคา" }, { value: "category", label: "หมวด" }, { value: "station", label: "สถานีครัว" }, { value: "active", label: "เปิด/ปิดขาย" }]} />

        {what === "price" && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label="ราคาของ"><Select value={price.target} options={TARGETS} onChange={(e) => set({ target: e.target.value as PriceRule["target"] })} /></Field>
              <Field label="ปรับ"><Select value={price.change} onChange={(e) => set({ change: e.target.value as Change })}
                options={[{ value: "up", label: "ขึ้น" }, { value: "down", label: "ลง" }, { value: "set", label: "เป็นราคาเดียว" }]} /></Field>
              <Field label={price.change === "set" ? "ราคา (บาท)" : "เท่าไร"}>
                <Input type="number" inputMode="decimal" min={0} max={percent ? 500 : 100_000} step="0.01" required value={price.amount} onChange={(e) => set({ amount: e.target.value })} />
              </Field>
              {price.change !== "set" && <Field label="หน่วย"><Select value={price.unit} onChange={(e) => set({ unit: e.target.value as Unit })} options={[{ value: "percent", label: "%" }, { value: "baht", label: "บาท" }]} /></Field>}
              {price.change !== "set" && <Field label="ปัดเป็นจำนวนเต็ม"><Select value={price.roundTo} options={ROUND} onChange={(e) => set({ roundTo: e.target.value })} /></Field>}
            </div>
            {rule && (changing.length === 0 ? <p className="text-sm text-stone-600">ราคาไม่เปลี่ยน ลองปรับมากกว่านี้หรือปัดให้ละเอียดขึ้น</p> : (
              <div className="max-h-72 overflow-y-auto rounded-lg border border-stone-200">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-stone-50 text-left text-stone-600">
                    <tr><th className="px-3 py-2 font-medium">เมนู</th><th className="px-3 py-2 text-right font-medium">เดิม</th><th className="px-3 py-2 text-right font-medium">ใหม่</th></tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {changing.flatMap((r) => r.changes.map(([key, label], n) => (
                      <tr key={`${r.item.id}:${key}`}>
                        <td className="px-3 py-2">{n === 0 && <span className="font-medium">{r.item.name}</span>}
                          {(price.target !== "dineIn" && (key !== "dineIn" || r.changes.length > 1)) && <span className="block text-xs text-stone-500">{label}</span>}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-stone-500">{r.before[key] == null ? "เท่าทานที่ร้าน" : thb(toBaht(r.before[key]))}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">{thb(toBaht(r.after[key] ?? 0))}</td>
                      </tr>
                    )))}
                  </tbody>
                </table>
              </div>
            ))}
            {free > 0 && <p className="text-sm text-amber-800">{free} เมนูจะเหลือ 0 บาท</p>}
            {tooHigh && <p className="text-sm text-red-700">มีราคาเกิน 100,000 บาท</p>}
            {branchPriced > 0 && <p className="text-sm text-amber-800">{branchPriced} เมนูมีบางสาขาตั้งราคาของตัวเองไว้ ราคาที่สาขานั้นจะไม่เปลี่ยน</p>}
          </>
        )}
        {what === "category" && (
          <Field label="ย้ายไปหมวด"><Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}
            options={[{ value: "", label: "ไม่มีหมวด" }, ...data.categories.map((c) => ({ value: c.id, label: c.name }))]} /></Field>
        )}
        {what === "station" && (
          <Field label="ส่งไปที่สถานีครัว"><Select value={station} onChange={(e) => setStation(e.target.value)}
            options={[{ value: "", label: "ไม่ต้องส่งครัว" }, ...data.stations.map((s) => ({ value: s.key, label: s.name }))]} /></Field>
        )}
        {what === "active" && (
          <Field label="การขาย" hint="ปิดขาย = เอาออกจาก POS และเมนูลูกค้าทุกสาขา จนกว่าจะเปิดใหม่"><Select value={active} onChange={(e) => setActive(e.target.value as "on" | "off")}
            options={[{ value: "off", label: "ปิดขาย" }, { value: "on", label: "เปิดขาย" }]} /></Field>
        )}

        {error && <ErrorNotice message={error} />}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>ยกเลิก</Button>
          <Button type="submit" loading={busy} disabled={count === 0 || (what === "price" && (!rule || tooHigh))}>{count > 0 ? `บันทึก ${count} เมนู` : "บันทึก"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
