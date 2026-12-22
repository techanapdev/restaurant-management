import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rows, unwrap } from "@/lib/api/route";
import type { AdjustPointsBody, Customer, Member, MemberErased, MemberExport, MemberLookupBody } from "../schema";

type Db = SupabaseClient<Database>;

/** The brand's customers, most recently seen first (RLS: member.read). */
export async function listCustomers(db: Db, tenantId: string, limit = 200): Promise<Customer[]> {
  const list = rows(
    await db
      .from("customers")
      .select("id, display_name, picture_url, line_user_id, phone, points, first_seen_at, last_seen_at, privacy_consented_at, marketing_consent_at")
      .eq("tenant_id", tenantId)
      .order("last_seen_at", { ascending: false })
      .limit(limit),
  );
  return list.map((c) => ({
    id: c.id,
    displayName: c.display_name,
    pictureUrl: c.picture_url,
    viaLine: c.line_user_id !== null,
    phone: c.phone,
    points: c.points,
    firstSeenAt: c.first_seen_at,
    lastSeenAt: c.last_seen_at,
    privacyConsentedAt: c.privacy_consented_at,
    marketingConsentAt: c.marketing_consent_at,
  }));
}

/**
 * A member by phone (null if none); with a name, adds them. member.read; adding
 * needs bill.settle and the customer's consent (notice version), else 422.
 */
export async function memberByPhone(db: Db, tenantId: string, body: MemberLookupBody): Promise<Member | null> {
  return unwrap(await db.rpc("member_by_phone", {
    p_tenant: tenantId,
    p_phone: body.phone,
    p_name: body.name,
    p_privacy_version: body.privacyNoticeVersion,
    p_marketing: body.marketingConsent ?? false,
  })) as Member | null;
}

/** Everything held about one member (member.manage, audit-logged). */
export async function exportMember(db: Db, customerId: string): Promise<MemberExport> {
  return unwrap(await db.rpc("export_member", { p_customer: customerId })) as unknown as MemberExport;
}

/** Erase a member on request (member.manage, audit-logged); bills stay without the link. */
export async function eraseMember(db: Db, customerId: string): Promise<MemberErased> {
  return unwrap(await db.rpc("erase_member", { p_customer: customerId })) as unknown as MemberErased;
}

/** The shop's URL name, for the link to its public privacy notice page. */
export async function tenantSlug(db: Db, tenantId: string): Promise<string | null> {
  const t = unwrap(await db.from("tenants").select("slug").eq("id", tenantId).maybeSingle());
  return t?.slug ?? null;
}

/** Names shown on the public privacy page (no login); null for unknown shops. */
export async function privacyNoticeInfo(db: Db, slug: string): Promise<{ name: string; legalName: string | null } | null> {
  return unwrap(await db.rpc("privacy_notice_info", { p_slug: slug })) as { name: string; legalName: string | null } | null;
}

/** Correct a balance with a reason (member.manage); returns the new balance. */
export async function adjustPoints(db: Db, customerId: string, body: AdjustPointsBody) {
  const points = unwrap(await db.rpc("adjust_points", { p_customer: customerId, p_delta: body.delta, p_note: body.note }));
  return { points };
}
