"use client";
import { ImagePicker } from "@/components/image-picker";
import { thb } from "@/lib/format";
import type { MenuPhotoItem } from "../schema";

export interface MenuPhotoRowProps {
  item: MenuPhotoItem;
  onPick: (file: File) => Promise<void>;
  onRemove: () => Promise<void>;
}

export function MenuPhotoRow({ item, onPick, onRemove }: MenuPhotoRowProps) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <div className="font-medium">{item.name}{!item.active && <span className="ml-2 text-xs text-stone-500">(ปิดขาย)</span>}</div>
        <div className="text-sm text-stone-500">{item.category ?? "ไม่มีหมวด"} · {thb(item.price)}</div>
      </div>
      <ImagePicker imageUrl={item.imageUrl} label={item.name} onPick={onPick} onRemove={item.hasUpload ? onRemove : undefined} />
    </li>
  );
}
