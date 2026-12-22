import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rows, unwrap } from "@/lib/api/route";
import type { AdjustPointsBody, Customer, Member, MemberLookupBody } from "../schema";

type Db = SupabaseClient<Database>;

/** The brand's customers, most recently seen first (RLS: member.read). */
export async function listCustomers(db: Db, tenantId: string, limit = 200): Promise<Customer[]> {
  const list = rows(
    await db
      .from("customers")
      .select("id, display_name, picture_url, line_user_id, phone, points, first_seen_at, last_seen_at")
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
  }));
}

/** A member by phone (null if none); with a name, adds them. member.read; adding needs bill.settle. */
export async function memberByPhone(db: Db, tenantId: string, body: MemberLookupBody): Promise<Member | null> {
  return unwrap(await db.rpc("member_by_phone", { p_tenant: tenantId, p_phone: body.phone, p_name: body.name })) as Member | null;
}

/** Correct a balance with a reason (member.manage); returns the new balance. */
export async function adjustPoints(db: Db, customerId: string, body: AdjustPointsBody) {
  const points = unwrap(await db.rpc("adjust_points", { p_customer: customerId, p_delta: body.delta, p_note: body.note }));
  return { points };
}
