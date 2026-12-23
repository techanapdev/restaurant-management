"use client";
import { IMAGE_BUCKET, IMAGE_RULES, checkPickedImage, fitWithin, imagePath, type ImageKind } from "@rm/platform/media";

/**
 * Resize a picked photo in the browser (WebP; logos PNG) within the kind's limits. The
 * original (often 5-10 MB, with EXIF location) never leaves the device.
 */
export async function resizeImage(file: File, kind: ImageKind): Promise<Blob> {
  const check = checkPickedImage(file);
  if (!check.ok) throw new Error(check.reason);
  const rule = IMAGE_RULES[kind];
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("เปิดรูปนี้ไม่ได้ (เบราว์เซอร์นี้อาจไม่รองรับ HEIC ลองใช้ JPEG)");
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height, rule.maxSide);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, rule.type, rule.quality));
  if (!blob) throw new Error("แปลงรูปไม่สำเร็จ");
  if (blob.size > rule.maxBytes) throw new Error("รูปยังใหญ่เกินไปหลังย่อขนาด");
  return blob;
}

/**
 * Resize and upload straight to Storage (the bucket's policies decide who may
 * write where). Returns the new object's path, to attach through the API.
 */
export async function uploadImage(
  file: File,
  kind: ImageKind,
  owner: { tenantId?: string; itemId?: string; userId?: string },
): Promise<string> {
  const blob = await resizeImage(file, kind);
  const path = imagePath(kind, owner, crypto.randomUUID());
  // Loaded on upload only, so screens with a photo picker do not carry the Supabase client.
  const { createClient } = await import("@/lib/supabase/client");
  const { error } = await createClient()
    .storage.from(IMAGE_BUCKET[kind])
    .upload(path, blob, { contentType: blob.type, cacheControl: "31536000", upsert: false });
  if (error) throw new Error("อัปโหลดรูปไม่สำเร็จ ลองอีกครั้ง");
  return path;
}
