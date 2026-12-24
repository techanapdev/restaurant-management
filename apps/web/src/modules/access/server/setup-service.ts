import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rows, unwrap } from "@/lib/api/route";
import { type OfferedPlan, fillDraft } from "@rm/platform/requests";
import type { CreatedShop, CreateShopBody, ReissuedInvitation, SetupShop, ShopDraft, ShopDraftBody, ShopTemplate } from "../schema";

type Db = SupabaseClient<Database>;

/** Shops I or my partner opened (for admins, also any without an owner), with the invitation and my access. */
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
    invitationExpiresAt: s.invitation_expires_at,
    canReissue: s.can_reissue,
    partnerName: s.partner_name,
    accessRequest: s.access_request as SetupShop["accessRequest"],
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
  return rows(await db.from("plans").select("key, name, branch_quota, min_branches, published").order("min_branches").order("monthly_price"));
}

type SavedDraft = Omit<ShopDraft, "slug" | "planKey"> & { slug: string | null; planKey: string | null };

/** Shops being prepared from accepted requests, oldest first (our own team only). */
export async function listShopDrafts(db: Db, plans: OfferedPlan[]): Promise<ShopDraft[]> {
  const saved = unwrap(await db.rpc("shop_draft_list")) as unknown as SavedDraft[];
  return saved.map((d) => fillDraft(d, plans));
}

export async function saveShopDraft(db: Db, requestId: string, body: ShopDraftBody) {
  const { error } = await db.rpc("save_shop_draft", {
    p_request: requestId,
    p_name: body.name,
    p_slug: body.slug,
    p_plan_key: body.planKey,
    p_owner_email: body.ownerEmail,
    p_business_type: (body.businessType ?? null)!, // null = not chosen yet; the generated type cannot say so
    p_first_branch_name: body.firstBranchName,
  });
  if (error) throw error;
  return { requestId };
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

/** A new link for the owner, to a corrected email if given. Links sent before stop working. */
export async function reissueOwnerInvitation(db: Db, tenantId: string, email?: string): Promise<ReissuedInvitation> {
  return unwrap(await db.rpc("reissue_owner_invitation", { p_tenant: tenantId, p_email: email })) as unknown as ReissuedInvitation;
}
