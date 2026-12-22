import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rows, unwrap } from "@/lib/api/route";
import type { SupportAccess } from "../schema";

type Db = SupabaseClient<Database>;

/** Who the owner has let into the shop (owner only: support.grant). */
export async function listSupportAccess(db: Db, tenantId: string): Promise<SupportAccess[]> {
  return rows(await db.rpc("support_access_list", { p_tenant: tenantId })).map((g) => ({
    id: g.id,
    userName: g.user_name,
    organisation: g.organisation,
    roleName: g.role_name,
    reason: g.reason,
    startsAt: g.starts_at,
    expiresAt: g.expires_at,
    revokedAt: g.revoked_at,
    active: g.active,
    renewable: g.renewable,
    viaConsent: g.via_consent,
    changes: Number(g.changes),
  }));
}

/** Another 30 days from now; the database checks the caller is the owner. */
export async function renewSupportAccess(db: Db, grantId: string) {
  return { id: unwrap(await db.rpc("renew_support_access", { p_grant: grantId })) };
}

export async function revokeSupportAccess(db: Db, grantId: string) {
  unwrap(await db.rpc("revoke_support_access", { p_grant: grantId }));
  return { id: grantId };
}
