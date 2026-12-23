import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rows, unwrap } from "@/lib/api/route";
import type { CreatedShop, CreateShopBody, SetupShop, ShopTemplate } from "../schema";

type Db = SupabaseClient<Database>;

/** Shops I created for owners, with the invitation and my access state. */
export async function listMySetupShops(db: Db): Promise<SetupShop[]> {
  return rows(await db.rpc("my_setup_shops")).map((s) => ({
    tenantId: s.tenant_id,
    tenantName: s.tenant_name,
    status: s.status,
    businessType: s.business_type,
    ownerEmail: s.owner_email,
    invitationToken: s.invitation_token,
    invitationStatus: s.invitation_status as SetupShop["invitationStatus"],
    accessUntil: s.access_until,
  }));
}

/** What each shop type starts with. */
export async function listShopTemplates(db: Db): Promise<ShopTemplate[]> {
  return rows(
    await db.from("shop_templates").select("business_type, name, description, categories, stations").order("sort"),
  ).map((t) => ({
    businessType: t.business_type,
    name: t.name,
    description: t.description,
    categories: t.categories,
    stations: (t.stations as Array<{ name: string }>).map((s) => s.name),
  }));
}

export async function listPlans(db: Db) {
  return rows(await db.from("plans").select("key, name, branch_quota").order("branch_quota"));
}

/** Create the shop, its first branch and the owner's invitation. */
export async function createShop(db: Db, body: CreateShopBody): Promise<CreatedShop> {
  const args = {
    p_name: body.name,
    p_slug: body.slug,
    p_plan_key: body.planKey,
    p_owner_email: body.ownerEmail,
    p_business_type: body.businessType,
    p_first_branch_name: body.firstBranchName,
    p_partner_id: body.partnerId,
  };
  return unwrap(
    body.requestId
      ? await db.rpc("create_tenant_from_request", { ...args, p_request: body.requestId })
      : await db.rpc("create_tenant", args),
  ) as unknown as CreatedShop;
}
