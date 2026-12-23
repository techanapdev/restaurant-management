import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError, fromDatabaseError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { menuImageUrl } from "@/lib/images/urls";
import { verifyLineCustomer } from "@/lib/line/api";
import { createAdminClient } from "@/lib/supabase/admin";
import type { JoinBody, LiffShop, LineMember, MemberUpdate } from "../schema";

type Db = SupabaseClient<Database>;
type Admin = ReturnType<typeof createAdminClient>;

/*
 * The shop's LIFF page. Customers have no login of ours: each call carries
 * their LINE ID token, LINE verifies it, and only then the line_* functions run
 * (service role) for that LINE user in that shop.
 */

/** Null when the shop is unknown, closed, or has not connected LINE. */
export async function getLiffShop(db: Db, tenantId: string): Promise<LiffShop | null> {
  const shop = unwrap(await db.rpc("liff_shop", { p_tenant: tenantId })) as unknown as
    (Omit<LiffShop, "logoUrl"> & { logoPath: string | null }) | null;
  if (!shop) return null;
  const { logoPath, ...rest } = shop;
  const invite = rest.invite && {
    ...rest.invite, value: Number(rest.invite.value), minSubtotal: Number(rest.invite.minSubtotal),
    maxDiscount: rest.invite.maxDiscount === null ? null : Number(rest.invite.maxDiscount),
  };
  return { ...rest, invite, logoUrl: logoPath ? menuImageUrl(logoPath) : null };
}

async function home(admin: Admin, tenantId: string, lineUserId: string): Promise<LineMember | null> {
  const m = unwrap(await admin.rpc("line_member_home", { p_tenant: tenantId, p_line_user_id: lineUserId })) as unknown as LineMember | null;
  return m && {
    ...m,
    coupons: m.coupons.map((c) => ({
      ...c, value: Number(c.value), minSubtotal: Number(c.minSubtotal), maxDiscount: c.maxDiscount == null ? null : Number(c.maxDiscount),
    })),
  };
}

const notJoined = () => new ApiError(422, "rule_violation", "สมัครสมาชิกก่อน");

/** The member, or null before they join. Reads only: nothing is stored about someone who just looks. */
export async function getMe(tenantId: string, idToken: string) {
  const admin = createAdminClient();
  const { userId } = await verifyLineCustomer(admin, tenantId, idToken);
  return home(admin, tenantId, userId);
}

/** Add a phone and take up an invitation; a refusal is reported beside the member, not thrown. */
async function phoneAndClaim(admin: Admin, tenantId: string, userId: string, phone?: string, ref?: string): Promise<string | null> {
  const p = { p_tenant: tenantId, p_line_user_id: userId };
  if (phone) {
    const { error } = await admin.rpc("line_set_phone", { ...p, p_phone: phone });
    if (error) return refusal(error);
  }
  if (ref) {
    const { error } = await admin.rpc("line_claim_referral", { ...p, p_code: ref });
    if (error) return refusal(error);
  }
  return null;
}
function refusal(error: { code?: string; message?: string }) {
  if (error.code !== "P0001") throw error;
  return fromDatabaseError(error).message;
}

export async function joinWithLine(tenantId: string, body: JoinBody): Promise<MemberUpdate> {
  const admin = createAdminClient();
  const profile = await verifyLineCustomer(admin, tenantId, body.idToken);
  unwrap(await admin.rpc("upsert_line_customer", {
    p_tenant: tenantId, p_line_user_id: profile.userId, p_name: profile.name ?? "",
    p_picture_url: profile.pictureUrl as string, // null: no picture
    p_privacy_version: body.privacyNoticeVersion, p_marketing: body.marketing,
  }));
  const problem = await phoneAndClaim(admin, tenantId, profile.userId, body.phone, body.ref);
  const member = await home(admin, tenantId, profile.userId);
  if (!member) throw notJoined();
  return { member, problem };
}

export async function claimInvite(tenantId: string, body: { idToken: string; phone?: string; ref?: string }): Promise<MemberUpdate> {
  const admin = createAdminClient();
  const { userId } = await verifyLineCustomer(admin, tenantId, body.idToken);
  const problem = await phoneAndClaim(admin, tenantId, userId, body.phone, body.ref);
  const member = await home(admin, tenantId, userId);
  if (!member) throw notJoined();
  return { member, problem };
}

export async function setMarketing(tenantId: string, idToken: string, on: boolean): Promise<LineMember> {
  const admin = createAdminClient();
  const { userId } = await verifyLineCustomer(admin, tenantId, idToken);
  unwrap(await admin.rpc("line_set_marketing", { p_tenant: tenantId, p_line_user_id: userId, p_on: on }));
  const member = await home(admin, tenantId, userId);
  if (!member) throw notJoined();
  return member;
}
