import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { getBotInfo } from "@/lib/line/api";
import type { LineSettings, LineSettingsBody } from "../schema";

type Db = SupabaseClient<Database>;

export async function getLineSettings(db: Db, tenantId: string): Promise<LineSettings> {
  const [tenant, line] = await Promise.all([
    db.from("tenants").select("line_login_channel_id").eq("id", tenantId).maybeSingle(),
    db.from("line_settings").select("liff_id, token_set_at").eq("tenant_id", tenantId).maybeSingle(),
  ]);
  const t = unwrap(tenant);
  if (!t) throw ApiError.notFound("ไม่พบร้าน");
  const l = unwrap(line);
  return { channelId: t.line_login_channel_id, liffId: l?.liff_id ?? null, tokenSetAt: l?.token_set_at ?? null };
}

export async function saveLineSettings(db: Db, tenantId: string, body: LineSettingsBody) {
  // null clears a value; the generated types mark the arguments required.
  unwrap(await db.rpc("save_line_settings", { p_tenant: tenantId, p_channel: body.channelId as string, p_liff: body.liffId as string }));
  return { tenantId };
}

/**
 * Kept in Supabase Vault by the database; it can be replaced or removed, never read back.
 * A new token is shown to LINE first, so a half-copied or revoked one is caught here, not at the first coupon.
 * The database still decides who may save it.
 */
export async function saveLineToken(db: Db, tenantId: string, token: string | null) {
  if (token && (await getBotInfo(token)).kind === "refused") {
    throw new ApiError(422, "rule_violation", "LINE ไม่รับ token นี้ คัดลอก Channel access token (long-lived) จากแท็บ Messaging API มาให้ครบทั้งบรรทัด");
  }
  unwrap(await db.rpc("save_line_token", { p_tenant: tenantId, p_token: token as string }));
  return { tenantId };
}
