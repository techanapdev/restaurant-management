"use client";
import { useRouter } from "next/navigation";
import type { ImageKind } from "@rm/platform/media";
import { ImagePicker } from "@/components/image-picker";
import { Panel, useToast } from "@/components/ui";
import { uploadImage } from "@/lib/images/upload";
import { menuImageUrl } from "@/lib/images/urls";
import { savePicture } from "./api-client";
import type { Branding, BrandPicture } from "./schema";

const PICTURES: Array<{ picture: BrandPicture; label: string; hint: string; shape: "wide" | "square" }> = [
  { picture: "cover", label: "รูปปก", hint: "แนวนอน กว้าง 1200 จุดขึ้นไป ระบบตัดขอบบนล่างให้พอดีจอ", shape: "wide" },
  { picture: "logo", label: "โลโก้", hint: "สี่เหลี่ยมจัตุรัส ใช้บนการ์ดและคูปองใน LINE ด้วย", shape: "square" },
];

/** Owner: the cover and logo on every customer page. `onSaved` refreshes what is showing them. */
export function BrandingPanel({ tenantId, branding, onSaved }: { tenantId: string; branding: Branding; onSaved?: () => void }) {
  const router = useRouter();
  const toast = useToast();

  async function save(picture: BrandPicture, path: string | null, done: string) {
    await savePicture(tenantId, picture, path);
    toast.success(done);
    router.refresh();
    onSaved?.();
  }

  return (
    <Panel title="รูปของร้าน" description="แสดงบนหน้าสมาชิก หน้าสั่งอาหาร และหน้าจองโต๊ะ">
      <div className="grid gap-6 sm:grid-cols-2">
        {PICTURES.map(({ picture, label, hint, shape }) => {
          const path = picture === "cover" ? branding.coverPath : branding.logoPath;
          return (
            <div key={picture} className="space-y-2">
              <p className="text-sm font-medium text-stone-800">{label}</p>
              <ImagePicker label={label} shape={shape} imageUrl={path && menuImageUrl(path)}
                onPick={async (file) => save(picture, await uploadImage(file, picture satisfies ImageKind, { tenantId }), `บันทึก${label}แล้ว`)}
                onRemove={() => save(picture, null, `ลบ${label}แล้ว`)} />
              <p className="text-sm text-stone-500">{hint}</p>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
