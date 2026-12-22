"use client";
import { useState } from "react";
import { EmptyState } from "@/components/ui";
import { uploadImage } from "@/lib/images/upload";
import * as menuApi from "./api-client";
import type { MenuPhotoItem } from "./schema";
import { MenuPhotoRow } from "./ui/menu-photo-row";

/** Brand menu photos: upload (resized in the browser), replace, remove. */
export function MenuPhotosScreen({ tenantId, initialItems }: { tenantId: string; initialItems: MenuPhotoItem[] }) {
  const [items, setItems] = useState(initialItems);
  const update = (id: string, imageUrl: string | null, hasUpload: boolean) =>
    setItems((list) => list.map((i) => (i.id === id ? { ...i, imageUrl, hasUpload } : i)));

  if (items.length === 0) return <EmptyState title="ยังไม่มีเมนู" />;
  const withPhoto = items.filter((i) => i.imageUrl).length;

  return (
    <section className="space-y-4">
      <p className="text-sm text-stone-600">
        มีรูปแล้ว {withPhoto}/{items.length} เมนู · รูปถูกย่อเป็น WebP ด้านยาวไม่เกิน 1200px ก่อนอัปโหลด
        แสดงใน POS และเมนู QR ของลูกค้า
      </p>
      <ul className="divide-y divide-stone-200 rounded-xl bg-white px-4 ring-1 ring-stone-200">
        {items.map((item) => (
          <MenuPhotoRow
            key={item.id}
            item={item}
            onPick={async (file) => {
              const path = await uploadImage(file, "menu", { tenantId, itemId: item.id });
              const { imageUrl } = await menuApi.setMenuImage(item.id, path);
              update(item.id, imageUrl, true);
            }}
            onRemove={async () => {
              const { imageUrl } = await menuApi.removeMenuImage(item.id);
              update(item.id, imageUrl, false);
            }}
          />
        ))}
      </ul>
    </section>
  );
}
