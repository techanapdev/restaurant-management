import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import type { PartnerDetail, PartnerInvitation, PartnerInvitationPreview, PartnerSummary, UpdatePartnerBody } from "../schema";

type Db = SupabaseClient<Database>;

/* The database lets only platform admins through, except for the last two (whoever holds the link). */

export async function listPartners(db: Db): Promise<PartnerSummary[]> {
  return unwrap(await db.rpc("partner_list")) as unknown as PartnerSummary[];
}

/** Null when there is no such partner. */
export async function getPartner(db: Db, partnerId: string): Promise<PartnerDetail | null> {
  const res = await db.rpc("partner_detail", { p_partner: partnerId });
  if (res.error?.code === "PT404") return null;
  return unwrap(res) as unknown as PartnerDetail;
}

export async function createPartner(db: Db, name: string) {
  return { id: unwrap(await db.rpc("create_partner", { p_name: name })) };
}

export async function updatePartner(db: Db, partnerId: string, body: UpdatePartnerBody) {
  const { error } = "name" in body
    ? await db.rpc("rename_partner", { p_partner: partnerId, p_name: body.name })
    : await db.rpc("set_partner_active", { p_partner: partnerId, p_active: body.active });
  if (error) throw error;
  return { id: partnerId };
}

export async function addMember(db: Db, partnerId: string, email: string) {
  return { userId: unwrap(await db.rpc("add_partner_member", { p_partner: partnerId, p_email: email })) };
}

export async function removeMember(db: Db, partnerId: string, userId: string) {
  const { error } = await db.rpc("remove_partner_member", { p_partner: partnerId, p_user: userId });
  if (error) throw error;
  return { userId };
}

export async function inviteMember(db: Db, partnerId: string, email: string): Promise<PartnerInvitation> {
  return unwrap(await db.rpc("invite_partner_member", { p_partner: partnerId, p_email: email })) as unknown as PartnerInvitation;
}

export async function revokeInvitation(db: Db, partnerId: string, invitationId: string) {
  const { error } = await db.rpc("revoke_partner_invitation", { p_partner: partnerId, p_invitation: invitationId });
  if (error) throw error;
  return { id: invitationId };
}

export async function getPartnerInvitation(db: Db, token: string): Promise<PartnerInvitationPreview | null> {
  return unwrap(await db.rpc("partner_invitation_preview", { p_token: token })) as unknown as PartnerInvitationPreview | null;
}

export async function acceptPartnerInvitation(db: Db, token: string) {
  return { partnerId: unwrap(await db.rpc("accept_partner_invitation", { p_token: token })) };
}
