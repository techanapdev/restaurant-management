import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import type { MenuItemRef, ModifierGroupBody, ModifierGroupEdit } from "../schema";

type Db = SupabaseClient<Database>;

/** The brand's active groups with their options and the items using them. */
export async function listModifierGroups(db: Db, tenantId: string): Promise<ModifierGroupEdit[]> {
  const [groups, links] = await Promise.all([
    db.from("modifier_groups")
      .select("id, name, min_select, max_select, modifier_options(id, name, price_delta, sort, active)")
      .eq("tenant_id", tenantId).eq("active", true).order("sort").order("name").then(rows),
    db.from("menu_item_modifier_groups").select("menu_item_id, group_id").eq("tenant_id", tenantId).then(rows),
  ]);
  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    minSelect: g.min_select,
    maxSelect: g.max_select,
    options: g.modifier_options
      .filter((o) => o.active)
      .sort((a, b) => a.sort - b.sort)
      .map((o) => ({ id: o.id, name: o.name, price: Number(o.price_delta) })),
    itemIds: links.filter((l) => l.group_id === g.id).map((l) => l.menu_item_id),
  }));
}

export async function listMenuItemRefs(db: Db, tenantId: string): Promise<MenuItemRef[]> {
  return rows(
    await db.from("menu_items").select("id, name, menu_categories(name)").eq("tenant_id", tenantId).eq("active", true)
      .order("sort").order("name"),
  ).map((i) => ({ id: i.id, name: i.name, category: i.menu_categories?.name ?? null }));
}

/** Create (no id) or update a group; the database checks menu.write. */
export async function saveModifierGroup(db: Db, tenantId: string, body: ModifierGroupBody, groupId?: string) {
  const id = unwrap(
    await db.rpc("save_modifier_group", { p_tenant: tenantId, p_group: { ...body, id: groupId ?? null } }),
  );
  return { id };
}

export async function updateModifierGroup(db: Db, groupId: string, body: ModifierGroupBody) {
  const g = unwrap(await db.from("modifier_groups").select("tenant_id").eq("id", groupId).maybeSingle());
  if (!g) throw ApiError.notFound("ไม่พบกลุ่มตัวเลือก");
  return saveModifierGroup(db, g.tenant_id, body, groupId);
}

export async function archiveModifierGroup(db: Db, groupId: string) {
  unwrap(await db.rpc("archive_modifier_group", { p_group: groupId }));
  return { id: groupId };
}
