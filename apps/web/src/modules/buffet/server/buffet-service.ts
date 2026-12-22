import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import type { BuffetAdmin, BuffetPackage, BuffetPackageBody, BuffetPricesBody } from "../schema";

type Db = SupabaseClient<Database>;

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

interface Rules {
  max_items_per_round?: number;
  round_minutes?: number;
  overtime_fee_per_15min?: number;
  grace_minutes?: number;
  leftover_fee_per_100g?: number;
}

/**
 * Packages with their included items and branch prices (RLS: menu.read).
 * `branchId` narrows branch prices to one branch (the branch page).
 */
export async function getBuffetAdmin(db: Db, tenantId: string, branchId?: string): Promise<BuffetAdmin> {
  let branchQuery = db.from("branches").select("id, name").eq("tenant_id", tenantId).eq("active", true).order("name");
  if (branchId) branchQuery = branchQuery.eq("id", branchId);
  const [packages, links, prices, branches, items] = await Promise.all([
    db.from("buffet_packages")
      .select("id, name, active, duration_minutes, price_adult, price_child, weekend_price_adult, weekend_price_child, rules")
      .eq("tenant_id", tenantId).order("name").then(rows),
    db.from("buffet_package_items").select("package_id, menu_item_id").eq("tenant_id", tenantId).then(rows),
    db.from("buffet_package_branch_prices")
      .select("package_id, branch_id, price_adult, price_child, weekend_price_adult, weekend_price_child")
      .eq("tenant_id", tenantId).then(rows),
    branchQuery.then(rows),
    db.from("menu_items").select("id, name, menu_categories(name)").eq("tenant_id", tenantId).eq("active", true)
      .order("sort").order("name").then(rows),
  ]);
  return {
    branches,
    items: items.map((i) => ({ id: i.id, name: i.name, category: i.menu_categories?.name ?? null })),
    packages: packages.map((p): BuffetPackage => {
      const r = (p.rules ?? {}) as Rules;
      return {
        id: p.id,
        name: p.name,
        active: p.active,
        durationMinutes: p.duration_minutes,
        priceAdult: Number(p.price_adult),
        priceChild: num(p.price_child),
        weekendPriceAdult: num(p.weekend_price_adult),
        weekendPriceChild: num(p.weekend_price_child),
        rules: {
          maxItemsPerRound: r.max_items_per_round ?? null,
          roundMinutes: r.round_minutes ?? null,
          overtimeFeePer15Min: num(r.overtime_fee_per_15min),
          graceMinutes: r.grace_minutes ?? null,
          leftoverFeePer100g: num(r.leftover_fee_per_100g),
        },
        itemIds: links.filter((l) => l.package_id === p.id).map((l) => l.menu_item_id),
        branchPrices: Object.fromEntries(
          prices
            .filter((bp) => bp.package_id === p.id && (!branchId || bp.branch_id === branchId))
            .map((bp) => [bp.branch_id, {
              priceAdult: num(bp.price_adult),
              priceChild: num(bp.price_child),
              weekendPriceAdult: num(bp.weekend_price_adult),
              weekendPriceChild: num(bp.weekend_price_child),
            }]),
        ),
      };
    }),
  };
}

/** Create (no id) or update a package with its items; the database checks menu.write. */
export async function saveBuffetPackage(db: Db, tenantId: string, body: BuffetPackageBody, packageId?: string) {
  const id = unwrap(await db.rpc("save_buffet_package", { p_tenant: tenantId, p_pkg: { ...body, id: packageId ?? null } }));
  return { id };
}

export async function updateBuffetPackage(db: Db, packageId: string, body: BuffetPackageBody) {
  const pkg = unwrap(await db.from("buffet_packages").select("tenant_id").eq("id", packageId).maybeSingle());
  if (!pkg) throw ApiError.notFound("ไม่พบแพ็กเกจ");
  return saveBuffetPackage(db, pkg.tenant_id, body, packageId);
}

/** A branch's own prices (all empty removes the override). branch.settings there, or brand menu.write. */
export async function setBranchPrices(db: Db, branchId: string, packageId: string, prices: BuffetPricesBody) {
  unwrap(await db.rpc("set_buffet_branch_price", { p_branch: branchId, p_package: packageId, p_prices: prices }));
  return { branchId, packageId };
}
