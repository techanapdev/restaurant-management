"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { matchPhotos } from "@rm/restaurant";
import { useRouter } from "next/navigation";
import { Badge, Button, Dialog, ErrorNotice, Icon, Select } from "@/components/ui";
import { uploadImage } from "@/lib/images/upload";
import * as menuApi from "../api-client";
import type { MenuEditorItem } from "../schema";

interface Photo { file: File; url: string; itemId: string; state: "ready" | "done" | string }
const MOST = 100;

/** Many dish photos at once: each file is matched to a dish by its name, the rest are chosen by hand. */
export function PhotosDialog({ tenantId, items, onClose }: { tenantId: string; items: MenuEditorItem[]; onClose: () => void }) {
  const router = useRouter();
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const options = useMemo(() => [{ value: "", label: "ไม่ใช้รูปนี้" }, ...items.map((i) => ({ value: i.id, label: i.imageUrl ? `${i.name} (มีรูปแล้ว)` : i.name }))], [items]);

  const choose = (list: FileList | null) => {
    const files = [...(list ?? [])].filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) return;
    setNote(files.length > MOST ? `เลือกได้ครั้งละ ${MOST} รูป ใช้ ${MOST} รูปแรก` : null);
    const kept = files.slice(0, MOST);
    const found = matchPhotos(kept.map((f) => f.name), items);
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = kept.map((f) => URL.createObjectURL(f));
    setPhotos(kept.map((file, i) => ({ file, url: urls.current[i]!, itemId: found[i] ?? "", state: "ready" })));
  };
  const set = (at: number, change: Partial<Photo>) => setPhotos((now) => now.map((p, i) => (i === at ? { ...p, ...change } : p)));

  const waiting = photos.filter((p) => p.itemId && p.state !== "done");
  const twice = new Set(waiting.map((p) => p.itemId)).size < waiting.length;
  const unmatched = photos.filter((p) => !p.itemId).length;

  async function save() {
    setBusy(true);
    // One after another: shrinking photos is heavy on a phone.
    for (const [i, p] of photos.entries()) {
      if (!p.itemId || p.state === "done") continue;
      try {
        await menuApi.setMenuImage(p.itemId, await uploadImage(p.file, "menu", { tenantId, itemId: p.itemId }));
        set(i, { state: "done" });
      } catch (err) {
        set(i, { state: err instanceof Error ? err.message : "ใส่รูปไม่สำเร็จ" });
      }
    }
    setBusy(false);
    router.refresh();
  }

  const done = photos.filter((p) => p.state === "done").length;
  return (
    <Dialog open title="ใส่รูปหลายเมนู" description="ตั้งชื่อไฟล์เป็นชื่อเมนู ระบบจะจับคู่ให้ รูปจะถูกย่อในเครื่องนี้ก่อนส่ง" onClose={() => !busy && onClose()} className="max-w-2xl"
      footer={<>
        <Button variant="secondary" disabled={busy} onClick={onClose}>{done > 0 && waiting.length === 0 ? "ปิด" : "ยกเลิก"}</Button>
        {waiting.length > 0 && <Button disabled={busy || twice} onClick={() => void save()}>{busy ? `กำลังใส่ ${done} จาก ${done + waiting.length}` : `ใส่ ${waiting.length} รูป`}</Button>}
      </>}>
      <div className="space-y-4">
        <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-stone-400 px-4 py-5 text-center hover:bg-stone-50 focus-within:outline-2 focus-within:outline-brand-600"
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!busy) choose(e.dataTransfer.files); }}>
          <Icon name="plus" className="text-stone-500" />
          <span className="font-medium text-stone-900">{photos.length === 0 ? "เลือกรูป หรือลากมาวาง" : "เลือกรูปชุดใหม่"}</span>
          <span className="text-sm text-stone-600">JPEG, PNG หรือ WebP ครั้งละไม่เกิน {MOST} รูป</span>
          <input type="file" accept="image/*" multiple disabled={busy} className="sr-only" onChange={(e) => { choose(e.target.files); e.target.value = ""; }} />
        </label>
        {note && <p role="status" className="text-sm text-stone-600">{note}</p>}
        {twice && <ErrorNotice message="มีเมนูที่ถูกเลือกมากกว่าหนึ่งรูป" />}
        {photos.length > 0 && (
          <>
            <p role="status" className="text-sm text-stone-600">{done > 0 ? `ใส่แล้ว ${done} รูป` : `จับคู่ได้ ${photos.length - unmatched} จาก ${photos.length} รูป`}{unmatched > 0 && done === 0 && " ที่เหลือเลือกเมนูเองได้"}</p>
            <ul className="divide-y divide-stone-100">
              {photos.map((p, i) => (
                <li key={p.url} className="flex flex-wrap items-center gap-3 py-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a file on this device */}
                  <img src={p.url} alt="" className="size-14 shrink-0 rounded-md object-cover" />
                  <div className="min-w-0 flex-1 basis-52 space-y-1">
                    <p className="truncate text-sm text-stone-600">{p.file.name}</p>
                    {p.state === "done" ? <p className="font-medium text-stone-900">{items.find((d) => d.id === p.itemId)?.name}</p>
                      : <Select aria-label={`เมนูของรูป ${p.file.name}`} value={p.itemId} disabled={busy} onChange={(e) => set(i, { itemId: e.target.value, state: "ready" })} options={options} />}
                    {p.state !== "ready" && p.state !== "done" && <p role="alert" className="text-sm text-red-700">{p.state}</p>}
                  </div>
                  {p.state === "done" && <Badge tone="success">ใส่แล้ว</Badge>}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Dialog>
  );
}
