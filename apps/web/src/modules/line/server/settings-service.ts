import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import type { LineSettings, LineSettingsBody } from "../schema";

type Db = SupabaseClient<Database>;

export async function getLineSettings(db: Db, tenantId: string): Promise<LineSettings> {
  const [tenant, line] = await Promise.all([
    db.from("tenants").select("line_login_channel_id, logo_path").eq("id", tenantId).maybeSingle(),
    db.from("line_settings").select("liff_id, token_set_at").eq("tenant_id", tenantId).maybeSingle(),
  ]);
  const t = unwrap(tenant);
  if (!t) throw ApiError.notFound("ไม่พบร้าน");
  const l = unwrap(line);
  return { channelId: t.line_login_channel_id, liffId: l?.liff_id ?? null, tokenSetAt: l?.token_set_at ?? null, logoPath: t.logo_path };
}

export async function saveLineSettings(db: Db, tenantId: string, body: LineSettingsBody) {
  // null clears a value; the generated types mark the arguments required.
  unwrap(await db.rpc("save_line_settings", { p_tenant: tenantId, p_channel: body.channelId as string, p_liff: body.liffId as string }));
  return { tenantId };
}

/** Kept in Supabase Vault by the database; it can be replaced or removed, never read back. */
export async function saveLineToken(db: Db, tenantId: string, token: string | null) {
  unwrap(await db.rpc("save_line_token", { p_tenant: tenantId, p_token: token as string }));
  return { tenantId };
}

/** Attach an uploaded logo (null removes it); the replaced file is deleted. */
export async function saveLogo(db: Db, tenantId: string, path: string | null) {
  const before = unwrap(await db.from("tenants").select("logo_path").eq("id", tenantId).maybeSingle());
  const row = unwrap(await db.from("tenants").update({ logo_path: path }).eq("id", tenantId).select("id").maybeSingle());
  if (!row) throw ApiError.forbidden();
  if (before?.logo_path && before.logo_path !== path) {
    const { error } = await db.storage.from("menu-images").remove([before.logo_path]);
    if (error) console.error(JSON.stringify({ level: "warn", event: "logo_cleanup_failed", tenantId }));
  }
  return { tenantId };
}
