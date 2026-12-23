import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rows, unwrap } from "@/lib/api/route";
import type { AskSupportBody, DecideSupportBody, GrantSupportBody, SupportAccess, SupportOptions } from "../schema";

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

export async function supportAccessOptions(db: Db, tenantId: string): Promise<SupportOptions> {
  return unwrap(await db.rpc("support_access_options", { p_tenant: tenantId })) as unknown as SupportOptions;
}

/** Let someone in for some days from now. It replaces any access they have here. */
export async function grantSupportAccess(db: Db, tenantId: string, body: GrantSupportBody) {
  return { id: unwrap(await db.rpc("grant_support_access", {
    p_tenant: tenantId, p_user: body.userId, p_role_key: body.roleKey, p_reason: body.reason,
    p_expires_at: new Date(Date.now() + body.days * 86_400_000).toISOString(),
  })) };
}

/** So many days from now; the database checks the caller is the owner. */
export async function renewSupportAccess(db: Db, grantId: string, days: number) {
  return { id: unwrap(await db.rpc("renew_support_access", { p_grant: grantId, p_days: days })) };
}

/** Ask the owner. Nothing opens until they allow it. */
export async function askSupportAccess(db: Db, tenantId: string, body: AskSupportBody) {
  return { id: unwrap(await db.rpc("ask_support_access", {
    p_tenant: tenantId, p_role_key: body.roleKey, p_days: body.days, p_reason: body.reason,
  })) };
}

export async function decideSupportRequest(db: Db, requestId: string, { approve, days }: DecideSupportBody) {
  return { grantId: unwrap(await db.rpc("decide_support_request", { p_request: requestId, p_approve: approve, p_days: days })) as string | null };
}

export async function revokeSupportAccess(db: Db, grantId: string) {
  unwrap(await db.rpc("revoke_support_access", { p_grant: grantId }));
  return { id: grantId };
}
