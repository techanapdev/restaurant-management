import "server-only";
import { menuItemImage } from "@/lib/images/urls";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import type { BulkEditBody, MenuEditorData, MenuItemBody } from "../schema";
import { listMenuTimes } from "./menu-times-service";

type Db = SupabaseClient<Database>;

/**
 * Brand menu master: items, categories and prices per channel. Reads need
 * menu.read; writes go straight to the tables and RLS allows them only with
 * menu.write at brand level.
 */
export async function getMenuEditor(db: Db, tenantId: string): Promise<MenuEditorData> {
  const [categories, stations, items, branchPrices, times] = await Promise.all([
    db.from("menu_categories").select("id, name").eq("tenant_id", tenantId).eq("active", true).order("sort").order("name").then(rows),
    db.from("kitchen_stations").select("key, name").eq("tenant_id", tenantId).order("name").then(rows),
    db.from("menu_items")
      .select("id, name, description, category_id, price, takeaway_price, delivery_price, station_key, active, image_path, image_url, updated_at")
      .eq("tenant_id", tenantId).order("sort").order("name").then(rows),
    db.from("menu_item_branch_overrides").select("menu_item_id").eq("tenant_id", tenantId)
      .or("price.not.is.null,takeaway_price.not.is.null,delivery_price.not.is.null").then(rows),
    listMenuTimes(db, tenantId),
  ]);
  const byKey = new Map(stations.map((s) => [s.key, s.name]));
  const ownPrice = new Set(branchPrices.map((o) => o.menu_item_id));
  return {
    categories,
    times,
    stations: [...byKey].map(([key, name]) => ({ key, name })),
    items: items.map((i) => ({
      id: i.id,
      updatedAt: i.updated_at,
      branchPrice: ownPrice.has(i.id),
      name: i.name,
      description: i.description,
      categoryId: i.category_id,
      price: Number(i.price),
      takeawayPrice: i.takeaway_price === null ? null : Number(i.takeaway_price),
      deliveryPrice: i.delivery_price === null ? null : Number(i.delivery_price),
      stationKey: i.station_key,
      active: i.active,
      imageUrl: menuItemImage(i),
      hasUpload: i.image_path !== null,
    })),
  };
}

const toRow = (b: MenuItemBody) => ({
  name: b.name,
  description: b.description || null,
  category_id: b.categoryId,
  price: b.price,
  takeaway_price: b.takeawayPrice,
  delivery_price: b.deliveryPrice,
  station_key: b.stationKey,
  active: b.active,
});

export async function createMenuItem(db: Db, tenantId: string, body: MenuItemBody) {
  const row = unwrap(await db.from("menu_items").insert({ tenant_id: tenantId, ...toRow(body) }).select("id").single());
  if (!row) throw ApiError.forbidden();
  return { id: row.id };
}

export async function updateMenuItem(db: Db, itemId: string, body: MenuItemBody) {
  // RLS hides rows the caller can't change, so "no row" covers both cases.
  const row = unwrap(await db.from("menu_items").update(toRow(body)).eq("id", itemId).select("id").maybeSingle());
  if (!row) throw ApiError.notFound("ไม่พบเมนู หรือไม่มีสิทธิ์แก้ไข");
  return { id: row.id };
}

export async function bulkEditMenu(db: Db, tenantId: string, body: BulkEditBody) {
  return { count: unwrap(await db.rpc("bulk_edit_menu", { p_tenant: tenantId, p_items: body.items, p_set: body.set })) };
}

export async function createMenuCategory(db: Db, tenantId: string, name: string) {
  const row = unwrap(await db.from("menu_categories").insert({ tenant_id: tenantId, name }).select("id, name").single());
  return row;
}
