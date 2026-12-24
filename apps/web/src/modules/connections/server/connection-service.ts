import "server-only";
import type { Database } from "@rm/db";
import { newApiKey, newWebhookSecret } from "@rm/platform/webhooks";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { addressProblem } from "@/lib/webhooks/post-public";
import { keyHash } from "@/lib/webhooks/key-hash";
import type { AiChange, Connections, DecideBody, NewKeyBody, NewWebhookBody } from "../schema";

type Db = SupabaseClient<Database>;

// The database lets only the shop's owner do any of this.

export async function getConnections(db: Db, tenantId: string): Promise<Connections> {
  const [made, apps, changes] = await Promise.all([db.rpc("connections", { p_tenant: tenantId }), db.rpc("connected_ai_apps", { p_tenant: tenantId }), db.rpc("ai_changes_of", { p_tenant: tenantId })]);
  return { ...(unwrap(made) as unknown as Omit<Connections, "apps" | "changes">), apps: unwrap(apps) as unknown as Connections["apps"], changes: unwrap(changes) as unknown as Connections["changes"] };
}

export async function createKey(db: Db, tenantId: string, body: NewKeyBody): Promise<{ key: string }> {
  const key = newApiKey();
  // The generated types say a uuid argument is never null; null means every branch.
  unwrap(await db.rpc("create_api_key", { p_tenant: tenantId, p_branch: body.branchId as string, p_name: body.name, p_token_hash: keyHash(key), p_tail: key.slice(-4) }));
  return { key };
}

export async function revokeKey(db: Db, id: string) {
  unwrap(await db.rpc("revoke_api_key", { p_key: id }));
  return { id };
}

export async function decideChange(db: Db, id: string, step: DecideBody["step"]): Promise<AiChange> {
  return unwrap(await db.rpc("decide_ai_change", { p_change: id, p_do: step })) as unknown as AiChange;
}

export async function createWebhook(db: Db, tenantId: string, body: NewWebhookBody): Promise<{ id: string; secret: string }> {
  const problem = addressProblem(body.url);
  if (problem) throw new ApiError(422, "rule_violation", problem);
  const secret = newWebhookSecret();
  const id = unwrap(await db.rpc("create_webhook", { p_tenant: tenantId, p_branch: body.branchId as string, p_url: body.url, p_events: body.events, p_secret: secret }));
  return { id: id as string, secret };
}

export async function setWebhookActive(db: Db, id: string, active: boolean) {
  unwrap(await db.rpc("set_webhook_active", { p_endpoint: id, p_active: active }));
  return { id };
}

export async function deleteWebhook(db: Db, id: string) {
  unwrap(await db.rpc("delete_webhook", { p_endpoint: id }));
  return { id };
}

export async function testWebhook(db: Db, id: string) {
  return { id: unwrap(await db.rpc("test_webhook", { p_endpoint: id })) as string };
}

export async function resendDelivery(db: Db, id: string) {
  unwrap(await db.rpc("resend_webhook", { p_delivery: id }));
  return { id };
}
