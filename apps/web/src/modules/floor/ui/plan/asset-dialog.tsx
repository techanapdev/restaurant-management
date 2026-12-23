"use client";
import { useState } from "react";
import { ImagePicker } from "@/components/image-picker";
import { Button, Dialog, ErrorNotice, Field, Input } from "@/components/ui";
import { uploadImage } from "@/lib/images/upload";
import { menuImageUrl } from "@/lib/images/urls";
import type { AssetBody, FloorAsset } from "../../schema";
import { FIXTURE_ICONS, type FixtureIcon } from "./fixture-icons";
import { Thumb } from "./thumb";

const COLORS = ["#eef1ef", "#e7dfd2", "#cfe4d6", "#d8e6ee", "#fbe0a8", "#f3d5cf", "#ddd6ec", "#c2c7c3"];
const BLANK: AssetBody = { name: "", shape: "rect", icon: "box", color: COLORS[0]!, w: 100, h: 60, imagePath: null };

export interface AssetDialogProps {
  tenantId: string;
  /** Null for a new one. */
  asset: FloorAsset | null;
  onClose: () => void;
  /** Throw to show an error. */
  onSave: (body: AssetBody) => Promise<void>;
  onDelete: () => Promise<void>;
}

/** The shop's own model: real size, shape, colour, and an icon or a picture from above. */
export function AssetDialog({ tenantId, asset, onClose, onSave, onDelete }: AssetDialogProps) {
  const [body, setBody] = useState<AssetBody>(() => (asset
    ? { name: asset.name, shape: asset.shape, icon: asset.icon, color: asset.color, w: asset.w, h: asset.h, imagePath: asset.imagePath }
    : BLANK));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<AssetBody>) => setBody((b) => ({ ...b, ...patch }));
  const imageUrl = body.imagePath && menuImageUrl(body.imagePath);
  const preview: FloorAsset = { id: "preview", active: true, ...body, w: body.w || 10, h: body.h || 10, imageUrl };

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (err) {
      setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
      setBusy(false);
    }
  }

  return (
    <Dialog open title={asset ? `แก้ไข ${asset.name}` : "เพิ่มของร้าน"} description="ใช้ได้กับผังของทุกสาขา" onClose={onClose}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void run(() => onSave(body)); }}>
        <div className="grid h-36 place-items-center rounded-lg bg-stone-50"><Thumb item={{ kind: "asset", asset: preview }} className="h-32 w-full" /></div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="col-span-2"><Field label="ชื่อ"><Input required maxLength={40} value={body.name} placeholder="เช่น ตู้เค้ก" onChange={(e) => set({ name: e.target.value })} /></Field></div>
          <Field label="กว้าง (ซม.)"><Input required type="number" inputMode="numeric" min={10} max={2000} value={body.w || ""} onChange={(e) => set({ w: Math.round(Number(e.target.value)) })} /></Field>
          <Field label="ยาว (ซม.)"><Input required type="number" inputMode="numeric" min={10} max={2000} value={body.h || ""} onChange={(e) => set({ h: Math.round(Number(e.target.value)) })} /></Field>
        </div>

        <div>
          <ImagePicker imageUrl={imageUrl} label={body.name || "ของร้าน"}
            onPick={async (file) => set({ imagePath: await uploadImage(file, "floor", { tenantId }) })}
            onRemove={async () => set({ imagePath: null })} />
          <p className="mt-1.5 text-xs text-stone-500">ใช้รูปมุมบนของจริง (PNG พื้นใสสวยที่สุด) หรือไม่ใส่รูป แล้วเลือกรูปทรงกับไอคอนด้านล่าง</p>
        </div>

        {!body.imagePath && (
          <>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <div role="group" aria-label="รูปทรง" className="grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-1">
                {([["rect", "เหลี่ยม"], ["round", "กลม"]] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={body.shape === value} onClick={() => set({ shape: value })}
                    className="h-8 rounded-md px-4 text-sm text-stone-600 aria-pressed:bg-white aria-pressed:font-medium aria-pressed:text-stone-900 pointer-coarse:h-11">{label}</button>
                ))}
              </div>
              <div role="group" aria-label="สี" className="flex flex-wrap gap-2">
                {COLORS.map((c, i) => (
                  <button key={c} type="button" aria-label={`สีที่ ${i + 1}`} aria-pressed={body.color === c} onClick={() => set({ color: c })} style={{ backgroundColor: c }}
                    className="size-8 rounded-md border border-stone-300 aria-pressed:outline-2 aria-pressed:outline-offset-2 aria-pressed:outline-brand-600 pointer-coarse:size-11" />
                ))}
              </div>
            </div>
            <div role="group" aria-label="ไอคอน" className="grid grid-cols-7 gap-1 sm:grid-cols-10">
              {(Object.keys(FIXTURE_ICONS) as FixtureIcon[]).map((k) => (
                <button key={k} type="button" aria-label={k} aria-pressed={body.icon === k} onClick={() => set({ icon: body.icon === k ? null : k })}
                  className="grid h-11 place-items-center rounded-lg text-stone-600 hover:bg-stone-100 aria-pressed:bg-brand-50 aria-pressed:text-brand-800 aria-pressed:outline-2 aria-pressed:outline-brand-600">
                  <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={FIXTURE_ICONS[k]} /></svg>
                </button>
              ))}
            </div>
          </>
        )}

        {error && <ErrorNotice message={error} />}
        <div className="flex items-center justify-between gap-2">
          {asset ? <Button variant="ghost" className="-ml-3 text-red-700!" disabled={busy} onClick={() => void run(onDelete)}>เอาออกจากรายการ</Button> : <span />}
          <Button type="submit" loading={busy}>บันทึก</Button>
        </div>
      </form>
    </Dialog>
  );
}
