"use client";
import { useEffect, useRef, useState } from "react";
import { MENU_BUTTONS, MENU_BUTTON_LABEL, type MenuButton } from "@rm/platform/line";
import { Button, ErrorNotice, Field, Select } from "@/components/ui";
import { uploadImage } from "@/lib/images/upload";
import { menuImageUrl } from "@/lib/images/urls";
import { drawMenu, menuFile } from "../lib/draw-menu";
import type { MenuBody, TiersPage } from "../schema";

const PLACES = ["ปุ่มซ้าย", "ปุ่มกลาง", "ปุ่มขวา"];

/** Draw a menu from the shop's picture and colour, exactly as LINE will show it. */
export function MenuEditor({ tenantId, shop, tierName, buttons: before, busy, error, onSave, onCancel }: {
  tenantId: string;
  shop: TiersPage["shop"];
  /** Null: everyone's menu. */
  tierName: string | null;
  buttons?: MenuButton[];
  busy: boolean;
  error: string | null;
  /** Gets a function that uploads the drawing. */
  onSave: (make: () => Promise<Omit<MenuBody, "tierId">>) => void;
  onCancel: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [buttons, setButtons] = useState<MenuButton[]>(before ?? ["wallet", "rewards", "news"]);
  const [picture, setPicture] = useState<ImageBitmap | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // Start with the shop's cover; without one the menu is the shop's colour.
  useEffect(() => {
    if (!shop.coverPath) return;
    const stop = new AbortController();
    fetch(menuImageUrl(shop.coverPath), { signal: stop.signal }).then((r) => (r.ok ? r.blob() : Promise.reject(new Error()))).then(createImageBitmap)
      .then((b) => { if (!stop.signal.aborted) setPicture((p) => p ?? b); }).catch(() => { /* the colour stays */ });
    return () => stop.abort();
  }, [shop.coverPath]);

  useEffect(() => {
    let gone = false;
    const draw = () => { if (!gone && canvas.current) drawMenu(canvas.current, { shopName: shop.name, tierName, buttons, color: shop.color, onColor: shop.onColor, picture }); };
    draw();
    void document.fonts.ready.then(draw);
    return () => { gone = true; };
  }, [shop, tierName, buttons, picture]);

  /** Choosing one that is already elsewhere swaps the two. */
  const choose = (i: number, b: MenuButton) => setButtons((now) => now.map((x, j) => (j === i ? b : x === b ? now[i]! : x)));

  async function pick(file: File | undefined) {
    if (!file) return;
    setProblem(null);
    try {
      setPicture(await createImageBitmap(file, { imageOrientation: "from-image" }));
    } catch {
      setProblem("เปิดรูปนี้ไม่ได้ ลองใช้ JPEG หรือ PNG");
    }
  }

  return (
    <div className="space-y-4">
      <canvas ref={canvas} role="img" aria-label={`ตัวอย่างเมนู ปุ่ม ${buttons.map((b) => MENU_BUTTON_LABEL[b]).join(" ")}`} className="aspect-[2500/1686] w-full rounded-lg ring-1 ring-stone-200" />
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg bg-white px-4 text-sm font-medium ring-1 ring-stone-300 focus-within:ring-2 focus-within:ring-brand-700 hover:bg-stone-50">
          เลือกรูปด้านบน<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        {picture && <Button variant="ghost" disabled={busy} onClick={() => setPicture(null)}>ใช้สีของร้านแทนรูป</Button>}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {PLACES.map((label, i) => (
          <Field key={label} label={label}>
            <Select value={buttons[i]} disabled={busy} onChange={(e) => choose(i, e.target.value as MenuButton)} options={MENU_BUTTONS.map((b) => ({ value: b, label: MENU_BUTTON_LABEL[b] }))} />
          </Field>
        ))}
      </div>
      {(problem ?? error) && <ErrorNotice message={(problem ?? error)!} />}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" disabled={busy} onClick={onCancel}>ยกเลิก</Button>
        <Button loading={busy} onClick={() => onSave(async () => ({ imagePath: await uploadImage(await menuFile(canvas.current!), "lineMenu", { tenantId }), buttons }))}>ตั้งเมนูใน LINE</Button>
      </div>
    </div>
  );
}
