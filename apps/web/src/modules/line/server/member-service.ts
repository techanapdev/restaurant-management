import "server-only";
import { after } from "next/server";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { ApiError, fromDatabaseError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { menuImageUrl } from "@/lib/images/urls";
import { verifyLineCustomer } from "@/lib/line/api";
import { askForEmailNews, stopEmailNews } from "@/lib/email/consent";
import { emailReady } from "@/lib/email/sender";
import { menuForLineUser } from "@/lib/line/menus";
import { createAdminClient } from "@/lib/supabase/admin";
import { SAMPLE_POINTS } from "../schema";
import type { EmailNewsBody, JoinBody, LiffShop, LineMember, MemberUpdate, Offer, ProfileBody, RedeemBody, ScanCode } from "../schema";

type Db = SupabaseClient<Database>;
type Admin = ReturnType<typeof createAdminClient>;

/*
 * The shop's LIFF page. Customers have no login of ours: each call carries
 * their LINE ID token, LINE verifies it, and only then the line_* functions run
 * (service role) for that LINE user in that shop.
 */

/** Null when the shop is unknown, closed, or has not connected LINE. */
export async function getLiffShop(db: Db, tenantId: string): Promise<LiffShop | null> {
  return toLiffShop(unwrap(await db.rpc("liff_shop", { p_tenant: tenantId })) as unknown as LiffShopRow | null);
}

type LiffShopRow = Omit<LiffShop, "logoUrl" | "coverUrl"> & { logoPath: string | null; coverPath: string | null };
function toLiffShop(shop: LiffShopRow | null): LiffShop | null {
  if (!shop) return null;
  const { logoPath, coverPath, ...rest } = shop;
  const invite = rest.invite && {
    ...rest.invite, value: Number(rest.invite.value), minSubtotal: Number(rest.invite.minSubtotal),
    maxDiscount: rest.invite.maxDiscount === null ? null : Number(rest.invite.maxDiscount),
  };
  return { ...rest, invite, logoUrl: logoPath && menuImageUrl(logoPath), coverUrl: coverPath && menuImageUrl(coverPath) };
}

async function home(admin: Admin, tenantId: string, lineUserId: string): Promise<LineMember | null> {
  const who = { p_tenant: tenantId, p_line_user_id: lineUserId };
  const m = unwrap(await admin.rpc("line_member_home", who)) as unknown as Omit<LineMember, keyof Area> | null;
  if (!m) return null;
  // Not set up: not offered, but whoever has it on can still turn it off.
  const emailNews = emailReady() || m.emailNews === "on" ? m.emailNews : null;
  return { ...m, emailNews, coupons: m.coupons.map(amounts), ...toArea(unwrap(await admin.rpc("line_member_area", who)) as unknown as AreaRow) };
}

const toArea = ({ posts, ...area }: AreaRow): Area => ({
  ...area, rewards: area.rewards.map(pictured), promotions: area.promotions.map(pictured),
  posts: posts.map(({ imagePath, price, ...p }) => ({ ...p, imageUrl: imagePath && menuImageUrl(imagePath), price: price === null ? null : Number(price) })),
});

/** The member page for staff to look at: what the shop shows everyone, with a made-up new member. */
export async function previewMember(db: Db, branchId: string): Promise<{ shop: LiffShop | null; member: LineMember }> {
  // The function is STABLE, so PostgREST runs it in a read-only transaction.
  const { shop, area } = unwrap(await db.rpc("customer_view_member", { p_branch: branchId })) as unknown as { shop: LiffShopRow | null; area: AreaRow };
  return {
    shop: toLiffShop(shop),
    member: {
      name: "สมาชิกตัวอย่าง", points: SAMPLE_POINTS, hasPhone: true, marketing: true, profile: null, emailNews: emailReady() ? "off" : null, coupons: [],
      referralCode: shop?.invite ? "REFXXXXXX" : null, ...toArea(area),
    },
  };
}
type Area = Pick<LineMember, "tier" | "history" | "rewards" | "promotions" | "posts" | "bookings" | "branches" | "orderBranches">;
type WithPath<T> = Omit<T, "imageUrl"> & { imagePath: string | null };
type AreaRow = Omit<Area, "posts" | "rewards" | "promotions"> & {
  posts: Array<WithPath<LineMember["posts"][number]>>;
  rewards: Array<WithPath<LineMember["rewards"][number]>>;
  promotions: Array<WithPath<LineMember["promotions"][number]>>;
};
const amounts = <T extends Pick<Offer, "value" | "minSubtotal"> & { maxDiscount?: number | null }>(o: T) =>
  ({ ...o, value: Number(o.value), minSubtotal: Number(o.minSubtotal), maxDiscount: o.maxDiscount == null ? null : Number(o.maxDiscount) });

function pictured<T extends Parameters<typeof amounts>[0] & { imagePath: string | null }>({ imagePath, ...o }: T) {
  return { ...amounts(o), imageUrl: imagePath && menuImageUrl(imagePath) };
}

const notJoined = () => new ApiError(422, "rule_violation", "สมัครสมาชิกก่อน");

/** The member, or null before they join. Reads only: nothing is stored about someone who just looks. */
export async function getMe(tenantId: string, idToken: string) {
  const admin = createAdminClient();
  const { userId } = await verifyLineCustomer(admin, tenantId, idToken);
  after(() => menuForLineUser(tenantId, userId));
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
  if (error.code !== "P0001" && error.code !== "PT404") throw error;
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

/** Turn news by email on (sends a confirmation link) or off, whatever they chose for LINE. */
export async function setEmailNews(tenantId: string, b: EmailNewsBody): Promise<MemberUpdate> {
  const admin = createAdminClient();
  const { userId } = await verifyLineCustomer(admin, tenantId, b.idToken);
  const who = { p_tenant: tenantId, p_line_user_id: userId };
  const problem = b.on ? await askForEmailNews(who, b.privacyNoticeVersion) : (await stopEmailNews(who), null);
  const member = await home(admin, tenantId, userId);
  if (!member) throw notJoined();
  return { member, problem };
}

/** Verify who is calling, do one thing as them, and answer with their page as it is now. */
async function asMember(tenantId: string, idToken: string,
  act: (admin: Admin, who: { p_tenant: string; p_line_user_id: string }) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>): Promise<MemberUpdate> {
  const admin = createAdminClient();
  const { userId } = await verifyLineCustomer(admin, tenantId, idToken);
  const { data, error } = await act(admin, { p_tenant: tenantId, p_line_user_id: userId });
  const problem = error ? refusal(error) : typeof data === "string" ? data : null;
  const member = await home(admin, tenantId, userId);
  if (!member) throw notJoined();
  return { member, problem };
}

export const redeemReward = (tenantId: string, b: RedeemBody) =>
  asMember(tenantId, b.idToken, (admin, who) => admin.rpc("line_redeem_reward", { ...who, p_reward: b.rewardId, p_request: b.requestId }));

export const saveProfile = (tenantId: string, b: z.output<typeof ProfileBody>) =>
  // null clears a value; the generated types mark the arguments required.
  asMember(tenantId, b.idToken, (admin, who) => admin.rpc("line_set_profile", {
    ...who, p_privacy_version: b.privacyNoticeVersion, p_birthday: b.birthday as string, p_gender: b.gender as string, p_email: b.email as string,
  }));

/** Keep a promotion code in the wallet. The function answers with the reason when it can't. */
export const saveCode = (tenantId: string, b: { idToken: string; code: string }) =>
  asMember(tenantId, b.idToken, (admin, who) => admin.rpc("line_save_code", { ...who, p_code: b.code }));

/** A new code for the counter; it replaces the one shown before. */
export async function newScanCode(tenantId: string, b: { idToken: string; coupon?: string }): Promise<ScanCode> {
  const admin = createAdminClient();
  const { userId } = await verifyLineCustomer(admin, tenantId, b.idToken);
  return unwrap(await admin.rpc("line_scan_code", { p_tenant: tenantId, p_line_user_id: userId, p_coupon: b.coupon })) as unknown as ScanCode;
}

/** The booking they just made on the booking page; its token proves it is theirs. */
export const attachBooking = (tenantId: string, b: { idToken: string; token: string }) =>
  asMember(tenantId, b.idToken, (admin, who) => admin.rpc("line_attach_booking", { ...who, p_token: b.token }));

export const cancelBooking = (tenantId: string, bookingId: string, idToken: string) =>
  asMember(tenantId, idToken, (admin, who) => admin.rpc("line_cancel_booking", { ...who, p_booking: bookingId }));
