"use client";
import { useEffect, useState } from "react";
import { Button, ErrorNotice } from "@/components/ui";
import { ImagePicker } from "@/components/image-picker";
import { resizeImage } from "@/lib/images/upload";
import type { MenuEditorData, MenuItemBody } from "../schema";

/** What to do with the photo when the form is saved. */
export type PhotoChange = { kind: "keep" } | { kind: "set"; file: File } | { kind: "remove" };

const field = "mt-1 block h-11 w-full rounded-lg border border-stone-300 bg-white px-3";

export const NEW_ITEM: MenuItemBody = {
  name: "", description: "", categoryId: null, price: 0, takeawayPrice: null, deliveryPrice: null, stationKey: null, active: true,
};

/** "" ⇄ null for the optional channel prices. */
const optional = (v: string) => (v.trim() === "" ? null : Number(v));
const shown = (v: number | null) => (v === null ? "" : String(v));

/** One menu item: photo, name, category, the three prices, kitchen station and whether it is on sale. */
export function MenuItemEditor({ initial, photo, data, onSave, onCancel }: {
  initial: MenuItemBody;
  /** The photo it has now. */
  photo: { imageUrl: string | null; hasUpload: boolean };
  data: Pick<MenuEditorData, "categories" | "stations">;
  onSave: (body: MenuItemBody, photo: PhotoChange) => Promise<void>;
  onCancel: () => void;
}) {
  const [item, setItem] = useState(initial);
  const [takeaway, setTakeaway] = useState(shown(initial.takeawayPrice));
  const [delivery, setDelivery] = useState(shown(initial.deliveryPrice));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [change, setChange] = useState<PhotoChange>({ kind: "keep" });
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const shownPhoto = change.kind === "set" ? preview : change.kind === "remove" ? null : photo.imageUrl;
  const set = (patch: Partial<MenuItemBody>) => setItem((i) => ({ ...i, ...patch }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave({ ...item, takeawayPrice: optional(takeaway), deliveryPrice: optional(delivery) }, change);
    } catch (err) {
      setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <ImagePicker
          imageUrl={shownPhoto}
          label={item.name || "เมนูใหม่"}
          onPick={async (file) => {
            // Resized here only to show it and to refuse a bad file now; it is uploaded on save.
            setPreview(URL.createObjectURL(await resizeImage(file, "menu")));
            setChange({ kind: "set", file });
          }}
          onRemove={change.kind === "set" || photo.hasUpload ? async () => {
            setPreview(null);
            setChange(photo.hasUpload ? { kind: "remove" } : { kind: "keep" });
          } : undefined}
        />
        <p className="mt-1 text-xs text-stone-500">แสดงใน POS และเมนู QR ของลูกค้า{change.kind !== "keep" && " · จะเปลี่ยนเมื่อกดบันทึก"}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm text-stone-600 sm:col-span-2">ชื่อเมนู
          <input required maxLength={80} value={item.name} onChange={(e) => set({ name: e.target.value })} className={field} />
        </label>
        <label className="text-sm text-stone-600">หมวด
          <select value={item.categoryId ?? ""} onChange={(e) => set({ categoryId: e.target.value || null })} className={field}>
            <option value="">ไม่มีหมวด</option>
            {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="text-sm text-stone-600">ส่งไปที่สถานีครัว
          <select value={item.stationKey ?? ""} onChange={(e) => set({ stationKey: e.target.value || null })} className={field}>
            <option value="">ไม่ต้องส่งครัว</option>
            {data.stations.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
          </select>
        </label>
      </div>

      <fieldset className="grid gap-3 sm:grid-cols-3">
        <legend className="mb-1 text-sm font-medium">ราคา (บาท)</legend>
        <label className="text-sm text-stone-600">ทานที่ร้าน
          <input required type="number" inputMode="decimal" min={0} step="0.01" value={item.price}
            onChange={(e) => set({ price: Number(e.target.value) })} className={`${field} text-right tabular-nums`} />
        </label>
        <label className="text-sm text-stone-600">กลับบ้าน
          <input type="number" inputMode="decimal" min={0} step="0.01" value={takeaway} placeholder="เท่าทานที่ร้าน"
            onChange={(e) => setTakeaway(e.target.value)} className={`${field} text-right tabular-nums`} />
        </label>
        <label className="text-sm text-stone-600">เดลิเวอรี
          <input type="number" inputMode="decimal" min={0} step="0.01" value={delivery} placeholder="เท่าทานที่ร้าน"
            onChange={(e) => setDelivery(e.target.value)} className={`${field} text-right tabular-nums`} />
        </label>
        <p className="text-xs text-stone-500 sm:col-span-3">
          เว้นว่างไว้ = ราคาเดียวกับทานที่ร้าน · ค่ากล่องให้เพิ่มเป็นเมนูแยก (เช่น “ค่ากล่อง”)
        </p>
      </fieldset>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={item.active} onChange={(e) => set({ active: e.target.checked })} className="size-5 accent-brand-700" />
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
