import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import { menuItemImage } from "@/lib/images/urls";

type Db = SupabaseClient<Database>;

/**
 * Attach an uploaded photo to a menu item (or remove it with null), then delete
 * the replaced file. RLS (menu.write, brand-wide) decides who may; the path
 * must sit in the item's own folder (checked here and by the database).
 */
export async function setMenuImage(db: Db, itemId: string, path: string | null): Promise<{ imageUrl: string | null }> {
  const item = unwrap(await db.from("menu_items").select("id, tenant_id, image_path, image_url").eq("id", itemId).maybeSingle());
  if (!item) throw ApiError.notFound("ไม่พบเมนู");
  if (path !== null && !path.startsWith(`${item.tenant_id}/${item.id}/`)) {
    throw new ApiError(422, "rule_violation", "รูปไม่ได้อยู่ในโฟลเดอร์ของเมนูนี้");
  }
  const updated = rows(await db.from("menu_items").update({ image_path: path }).eq("id", itemId).select("id, image_path, image_url"));
  if (updated.length === 0) throw ApiError.forbidden("ไม่มีสิทธิ์แก้เมนูนี้");

  if (item.image_path && item.image_path !== path) {
    // Best effort: a leftover file costs a little storage, never correctness.
    const { error } = await db.storage.from("menu-images").remove([item.image_path]);
    if (error) console.warn("menu image cleanup failed", { path: item.image_path, error: error.message });
  }
  return { imageUrl: menuItemImage(updated[0]!) };
}
