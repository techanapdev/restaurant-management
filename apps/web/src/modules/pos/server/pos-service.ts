import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import { BillingSettings, type PosConfig, type PosMenu } from "../schema";

type Db = SupabaseClient<Database>;

/**
 * Branch rows are visible tenant-wide (for transfers, reports), so device
 * config needs an explicit check that the caller works at this branch.
 */
export async function assertBranchAccess(db: Db, branchId: string, perm = "order.read") {
  const allowed = unwrap(await db.rpc("has_branch_permission", { p_branch: branchId, p_perm: perm }));
  if (!allowed) throw ApiError.notFound("ไม่พบสาขา");
}

/** Everything the POS / kitchen screen needs about a branch besides the menu. */
export async function getPosConfig(db: Db, branchId: string): Promise<PosConfig> {
  await assertBranchAccess(db, branchId);
  const branch = unwrap(
    await db.from("branches").select("id, tenant_id, name, settings").eq("id", branchId).maybeSingle(),
  );
  if (!branch) throw ApiError.notFound("ไม่พบสาขา");

  const stations = rows(
    await db.from("kitchen_stations").select("key, name, output").eq("branch_id", branchId).order("name"),
  );
  const settings = (branch.settings ?? {}) as { billing?: unknown };

  return {
    tenantId: branch.tenant_id,
    branchId: branch.id,
    branchName: branch.name,
    billing: BillingSettings.parse(settings.billing),
    stations,
  };
}

/** Available items for a branch with branch overrides applied (branch_menu view). */
export async function getBranchMenu(db: Db, branchId: string): Promise<PosMenu> {
  await assertBranchAccess(db, branchId, "menu.read");
  const items = rows(
    await db
      .from("branch_menu")
      .select("menu_item_id, category_id, tenant_id, name, price, station_key, image_url, sort")
      .eq("branch_id", branchId)
      .eq("available", true)
      .order("sort")
      .order("name"),
  );
  const tenantId = items[0]?.tenant_id;
  const categories = tenantId
    ? rows(
        await db.from("menu_categories").select("id, name").eq("tenant_id", tenantId).eq("active", true).order("sort"),
      )
    : [];

  return {
    categories,
    items: items.map((i) => ({
      menuItemId: i.menu_item_id!,
      categoryId: i.category_id,
      name: i.name!,
      price: Number(i.price),
      stationKey: i.station_key,
      imageUrl: i.image_url,
    })),
  };
}
