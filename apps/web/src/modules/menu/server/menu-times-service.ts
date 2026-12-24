import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import type { MenuTime, MenuTimeBody } from "../schema";

type Db = SupabaseClient<Database>;

/** Times of day some of the menu is limited to. RLS: menu.read to see them, menu.write for the brand to change them. */
export async function listMenuTimes(db: Db, tenantId: string): Promise<MenuTime[]> {
  const times = rows(await db.from("menu_times").select("id, name, days, starts, ends, menu_time_links(category_id, menu_item_id)")
    .eq("tenant_id", tenantId).order("starts").order("name"));
  return times.map((t) => ({
    id: t.id, name: t.name, days: t.days, start: t.starts.slice(0, 5), end: t.ends.slice(0, 5),
    categoryIds: t.menu_time_links.flatMap((l) => l.category_id ?? []),
    itemIds: t.menu_time_links.flatMap((l) => l.menu_item_id ?? []),
  }));
}

export async function saveMenuTime(db: Db, tenantId: string, timeId: string | null, body: MenuTimeBody) {
  const id = unwrap(await db.rpc("save_menu_time", {
    p_tenant: tenantId, p_id: timeId as string /* null: a new one */, p_name: body.name, p_days: body.days,
    p_start: body.start, p_end: body.end, p_categories: body.categoryIds, p_items: body.itemIds,
  }));
  return { id };
}

export async function deleteMenuTime(db: Db, tenantId: string, timeId: string) {
  const row = unwrap(await db.from("menu_times").delete().eq("id", timeId).eq("tenant_id", tenantId).select("id").maybeSingle());
  if (!row) throw ApiError.notFound("ไม่พบช่วงเวลานี้ หรือไม่มีสิทธิ์แก้ไข");
  return { id: row.id };
}
