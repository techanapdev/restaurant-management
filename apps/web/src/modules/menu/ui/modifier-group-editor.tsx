"use client";
import { useState } from "react";
import { Button, ErrorNotice } from "@/components/ui";
import type { MenuItemRef, ModifierGroupBody } from "../schema";

type Draft = ModifierGroupBody & { options: Array<{ id?: string; name: string; price: number }> };

const field = "h-10 rounded-lg border border-stone-300 px-3";
export const EMPTY_GROUP: Draft = { name: "", minSelect: 0, maxSelect: 1, options: [{ name: "", price: 0 }], itemIds: [] };

/** Edit one group: name, how many to pick, options with prices, and the items that use it. */
export function ModifierGroupEditor({ initial, items, onSave, onCancel, onArchive }: {
  initial: Draft;
  items: MenuItemRef[];
  onSave: (body: ModifierGroupBody) => Promise<void>;
  onCancel: () => void;
  onArchive?: () => Promise<void>;
}) {
  const [g, setG] = useState<Draft>(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Draft>) => setG((d) => ({ ...d, ...patch }));
  const setOption = (i: number, patch: Partial<Draft["options"][number]>) =>
    set({ options: g.options.map((o, j) => (j === i ? { ...o, ...patch } : o)) });

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await onSave({ ...g, options: g.options.filter((o) => o.name.trim() !== "") });
    } catch (err) {
      setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm text-stone-600">ชื่อกลุ่ม
          <input value={g.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} placeholder="เช่น ความหวาน" className={`mt-1 block w-56 ${field}`} />
        </label>
        <label className="text-sm text-stone-600">ต้องเลือกอย่างน้อย
          <input type="number" min={0} max={10} value={g.minSelect} onChange={(e) => set({ minSelect: Number(e.target.value) })} className={`mt-1 block w-24 ${field}`} />
        </label>
        <label className="text-sm text-stone-600">เลือกได้สูงสุด
          <input type="number" min={1} max={20} value={g.maxSelect} onChange={(e) => set({ maxSelect: Number(e.target.value) })} className={`mt-1 block w-24 ${field}`} />
        </label>
        <p className="pb-2 text-xs text-stone-500">{g.minSelect > 0 ? "ลูกค้าต้องเลือก" : "ไม่บังคับเลือก"}</p>
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">ตัวเลือก (ราคาบวกเพิ่ม บาท)</legend>
        {g.options.map((o, i) => (
          <div key={o.id ?? `new-${i}`} className="flex items-center gap-2">
            <input aria-label={`ชื่อตัวเลือก ${i + 1}`} value={o.name} maxLength={60} onChange={(e) => setOption(i, { name: e.target.value })}
              placeholder="เช่น หวานน้อย" className={`min-w-0 flex-1 ${field}`} />
            <input aria-label={`ราคาบวกเพิ่ม ${i + 1}`} type="number" min={0} step="0.25" value={o.price}
              onChange={(e) => setOption(i, { price: Number(e.target.value) })} className={`w-28 text-right tabular-nums ${field}`} />
            <Button size="sm" variant="ghost" aria-label={`ลบตัวเลือก ${i + 1}`} disabled={g.options.length === 1}
              onClick={() => set({ options: g.options.filter((_, j) => j !== i) })}>ลบ</Button>
          </div>
        ))}
        <Button size="sm" variant="secondary" disabled={g.options.length >= 30}
          onClick={() => set({ options: [...g.options, { name: "", price: 0 }] })}>+ เพิ่มตัวเลือก</Button>
      </fieldset>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">ใช้กับเมนู</legend>
        <div className="grid max-h-56 gap-1 overflow-y-auto rounded-lg p-2 ring-1 ring-stone-200 sm:grid-cols-2">
          {items.map((it) => (
            <label key={it.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={g.itemIds.includes(it.id)} className="size-4 accent-brand-700"
                onChange={(e) => set({ itemIds: e.target.checked ? [...g.itemIds, it.id] : g.itemIds.filter((x) => x !== it.id) })} />
              <span>{it.name}</span>
              {it.category && <span className="text-xs text-stone-400">{it.category}</span>}
            </label>
          ))}
        </div>
      </fieldset>

      {error && <ErrorNotice message={error} />}
      <div className="flex flex-wrap gap-2">
        <Button onClick={save} disabled={busy || !g.name.trim()}>{busy ? "กำลังบันทึก…" : "บันทึกกลุ่ม"}</Button>
        <Button variant="ghost" onClick={onCancel}>ยกเลิก</Button>
        {onArchive && (
          <Button variant="ghost" className="ml-auto text-red-700!" disabled={busy}
            onClick={() => onArchive().catch((err: unknown) => setError(err instanceof Error ? err.message : "ลบไม่สำเร็จ"))}>
            เลิกใช้กลุ่มนี้
          </Button>
        )}
      </div>
    </div>
  );
}
