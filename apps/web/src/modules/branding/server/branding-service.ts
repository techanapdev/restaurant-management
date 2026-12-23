import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { removePublicImage } from "@/lib/images/storage";
import type { Branding, BrandPicture } from "../schema";

type Db = SupabaseClient<Database>;

export async function getBranding(db: Db, tenantId: string): Promise<Branding> {
  const t = unwrap(await db.from("tenants").select("logo_path, cover_path").eq("id", tenantId).maybeSingle());
  if (!t) throw ApiError.notFound("ไม่พบร้าน");
  return { logoPath: t.logo_path, coverPath: t.cover_path };
}

/** Attach an uploaded picture (null removes it); the replaced file is deleted. */
export async function savePicture(db: Db, tenantId: string, picture: BrandPicture, path: string | null) {
  const before = await getBranding(db, tenantId);
  const change = picture === "logo" ? { logo_path: path } : { cover_path: path };
  const row = unwrap(await db.from("tenants").update(change).eq("id", tenantId).select("id").maybeSingle());
  if (!row) throw ApiError.forbidden();
  const old = picture === "logo" ? before.logoPath : before.coverPath;
  if (old && old !== path) await removePublicImage(db, old, `${picture}_cleanup_failed`);
  return { tenantId };
}
