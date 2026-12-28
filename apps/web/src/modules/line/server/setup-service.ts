import "server-only";
import type { Database } from "@rm/db";
import { addFriendUrl, canTakeWebhooks, lineReadiness, lineSetupChecks, lineWebhookUrl, webhookTestText } from "@rm/platform/line";
import { can, type AccessScope } from "@rm/platform/rbac";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { getBotInfo, getWebhookEndpoint, setWebhookEndpoint, testWebhookEndpoint } from "@/lib/line/api";
import { SITE } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import type { LineSetupStatus } from "../schema";

type Db = SupabaseClient<Database>;

/*
 * Checks of the shop's LINE for its owner. Each call first proves, as the signed-in user, that they may change
 * the shop's settings; only then is the token read (service role). The token never leaves the server.
 */

async function ownerToken(db: Db, tenantId: string): Promise<string | null> {
  const scopes = (unwrap(await db.rpc("my_access")) ?? []) as AccessScope[];
  if (!can(scopes, "tenant.update", { tenantId })) throw ApiError.forbidden("เฉพาะเจ้าของร้านตั้งค่า LINE ได้");
  return unwrap(await createAdminClient().rpc("line_message_token", { p_tenant: tenantId }));
}

const webhookOf = (tenantId: string) => lineWebhookUrl(SITE.url, tenantId);

/** What works and what is left, asking LINE with the shop's token where there is one. */
export async function checkLineSetup(db: Db, tenantId: string): Promise<LineSetupStatus> {
  const token = await ownerToken(db, tenantId);
  const [tenant, line] = await Promise.all([
    db.from("tenants").select("line_login_channel_id").eq("id", tenantId).maybeSingle(),
    db.from("line_settings").select("liff_id, token_set_at, secret_set_at").eq("tenant_id", tenantId).maybeSingle(),
  ]);
  const t = unwrap(tenant);
  if (!t) throw ApiError.notFound("ไม่พบร้าน");
  const l = unwrap(line);
  const bot = token ? await getBotInfo(token) : null;
  // Without a working token LINE would refuse this too.
  const webhook = token && bot?.kind === "ok" ? await getWebhookEndpoint(token) : null;
  const expectedWebhook = webhookOf(tenantId);
  const checks = lineSetupChecks({
    channelId: t.line_login_channel_id, liffId: l?.liff_id ?? null, tokenSet: Boolean(l?.token_set_at), secretSet: Boolean(l?.secret_set_at),
    bot, webhook, expectedWebhook,
  });
  const info = bot?.kind === "ok" ? bot.value : null;
  return {
    checks,
    ready: lineReadiness(checks),
    oa: info ? { name: info.name, basicId: info.basicId, pictureUrl: info.pictureUrl, addFriendUrl: addFriendUrl(info.basicId) } : null,
    webhookUrl: expectedWebhook,
    memberUrl: l?.liff_id ? `https://liff.line.me/${l.liff_id}` : null,
  };
}

async function tokenForWebhook(db: Db, tenantId: string) {
  const token = await ownerToken(db, tenantId);
  if (!token) throw new ApiError(422, "rule_violation", "ใส่ Channel access token ก่อน");
  const url = webhookOf(tenantId);
  if (!canTakeWebhooks(url)) throw new ApiError(422, "rule_violation", "LINE ส่งได้เฉพาะเว็บ https ที่เปิดจากอินเทอร์เน็ต ตั้งค่านี้บนเว็บที่ขึ้นจริงแล้ว");
  return { token, url };
}

/** Point the OA's webhook at this shop, so the owner need not copy the address into LINE's console. */
export async function setLineWebhook(db: Db, tenantId: string) {
  const { token, url } = await tokenForWebhook(db, tenantId);
  if (!(await setWebhookEndpoint(token, url))) throw new ApiError(502, "unavailable", "LINE ไม่รับ Webhook URL ลองอีกครั้ง หรือตรวจ token");
  return { webhookUrl: url };
}

/** Have LINE send a signed test event to us: proves the address, Use webhook and the channel secret together. */
export async function testLineWebhook(db: Db, tenantId: string): Promise<{ ok: boolean; message: string }> {
  const { token, url } = await tokenForWebhook(db, tenantId);
  const result = await testWebhookEndpoint(token, url);
  if (!result) throw new ApiError(502, "unavailable", "ติดต่อ LINE ไม่ได้ ลองอีกครั้ง");
  return result.ok ? { ok: true, message: "LINE ส่งถึงระบบแล้ว บอทพร้อมใช้" } : { ok: false, message: webhookTestText[result.why] };
}
