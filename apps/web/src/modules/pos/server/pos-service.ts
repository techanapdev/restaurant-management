import "server-only";
import type { Database } from "@rm/db";
import { DELIVERY_APPS, deliveryRates, type SaleTime } from "@rm/restaurant";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { assertBranchAccess } from "@/lib/api/access";
import { menuItemImage } from "@/lib/images/urls";
import { rows, unwrap } from "@/lib/api/route";
import { BillingSettings, PayTimingSettings, type PosConfig, type PosMenu, type PosMenuItem } from "../schema";

type Db = SupabaseClient<Database>;

/** Everything the POS / kitchen screen needs about a branch besides the menu. */
export async function getPosConfig(db: Db, branchId: string): Promise<PosConfig> {
  await assertBranchAccess(db, branchId);
  const branch = unwrap(
    await db.from("branches").select("id, tenant_id, name, settings, timezone").eq("id", branchId).maybeSingle(),
  );
  if (!branch) throw ApiError.notFound("ไม่พบสาขา");

  const [stations, byBridge, features] = await Promise.all([
    db.from("kitchen_stations").select("key, name, output").eq("branch_id", branchId).order("name").then(rows),
    db.rpc("branch_prints_tickets", { p_branch: branchId }),
    db.rpc("shop_features", { p_tenant: branch.tenant_id }),
  ]);
  const ticketsByBridge = unwrap(byBridge) === true;
  const rates = (features.data as { delivery_apps?: boolean } | null)?.delivery_apps ? deliveryRates(branch.settings) : {};
  const settings = (branch.settings ?? {}) as { billing?: unknown; payTiming?: unknown; pickup?: { enabled?: unknown } | null };

  return {
    tenantId: branch.tenant_id,
    branchId: branch.id,
    branchName: branch.name,
    timezone: branch.timezone,
    billing: BillingSettings.parse(settings.billing),
    // A bad value falls back to the defaults rather than breaking the POS.
    payTiming: PayTimingSettings.catch({ dine_in: "after", takeaway: "before" }).parse(settings.payTiming),
    stations,
    ticketsByBridge,
    deliveryApps: DELIVERY_APPS.filter((a) => a.key in rates).map((a) => a.key),
    pickup: settings.pickup?.enabled === true,
  };
}

/** Items for a branch (sold-out ones apart) with branch overrides applied (branch_menu view). */
export async function getBranchMenu(db: Db, branchId: string): Promise<PosMenu> {
  await assertBranchAccess(db, branchId, "menu.read");
  const items = rows(
    await db
      .from("branch_menu")
      .select("menu_item_id, category_id, tenant_id, name, price, takeaway_price, delivery_price, station_key, image_url, image_path, sort, sold_out, sold_out_on, sale_times")
      .eq("branch_id", branchId)
      .or("available.eq.true,sold_out.eq.true")
      .order("sort")
      .order("name"),
  );
  const tenantId = items[0]?.tenant_id;
  const [categories, groups, links] = tenantId
    ? await Promise.all([
        db.from("menu_categories").select("id, name").eq("tenant_id", tenantId).eq("active", true).order("sort").then(rows),
        db.from("modifier_groups")
          .select("id, name, min_select, max_select, sort, modifier_options(id, name, price_delta, sort, active)")
          .eq("tenant_id", tenantId).eq("active", true).order("sort").then(rows),
        db.from("menu_item_modifier_groups").select("menu_item_id, group_id, sort").eq("tenant_id", tenantId).order("sort").then(rows),
      ])
    : [[], [], []];
  const groupIdsByItem = new Map<string, string[]>();
  const activeGroups = new Set(groups.map((g) => g.id));
  for (const l of links) {
    if (activeGroups.has(l.group_id)) groupIdsByItem.set(l.menu_item_id, [...(groupIdsByItem.get(l.menu_item_id) ?? []), l.group_id]);
  }

  const toItem = (i: (typeof items)[number]): PosMenuItem => ({
    menuItemId: i.menu_item_id!,
    categoryId: i.category_id,
    name: i.name!,
    price: Number(i.price),
    takeawayPrice: i.takeaway_price === null ? null : Number(i.takeaway_price),
    deliveryPrice: i.delivery_price === null ? null : Number(i.delivery_price),
    stationKey: i.station_key,
    imageUrl: menuItemImage({ image_path: i.image_path, image_url: i.image_url }),
    modifierGroupIds: groupIdsByItem.get(i.menu_item_id!) ?? [],
    sort: i.sort ?? 0,
    saleTimes: i.sale_times as unknown as SaleTime[] | null,
  });

  return {
    categories,
    modifierGroups: groups.map((g) => ({
      id: g.id,
      name: g.name,
      minSelect: g.min_select,
      maxSelect: g.max_select,
      options: g.modifier_options
        .filter((o) => o.active)
        .sort((a, b) => a.sort - b.sort)
        .map((o) => ({ id: o.id, name: o.name, price: Number(o.price_delta) })),
    })),
    items: items.filter((i) => !i.sold_out).map(toItem),
    soldOutItems: items.filter((i) => i.sold_out).map((i) => ({ ...toItem(i), today: i.sold_out_on !== null })),
  };
}
