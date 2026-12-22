import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import type { AcceptedInvitation, InvitationPreview } from "../schema";

type Db = SupabaseClient<Database>;

/** What an invitation link is for; anyone holding the token may see it. */
export async function getInvitation(db: Db, token: string): Promise<InvitationPreview> {
  const preview = unwrap(await db.rpc("invitation_preview", { p_token: token }));
  if (!preview) throw ApiError.notFound("ไม่พบคำเชิญนี้");
  return preview as unknown as InvitationPreview;
}

/**
 * Accept as the signed-in user. For an owner, `setupConsent` lets the setup
 * team work in the shop for 30 days (the owner can renew or revoke it).
 */
export async function acceptInvitation(db: Db, token: string, setupConsent: boolean): Promise<AcceptedInvitation> {
  return unwrap(
    await db.rpc("accept_invitation", { p_token: token, p_setup_consent: setupConsent }),
  ) as unknown as AcceptedInvitation;
}
