import "server-only";
import {
  LINE_VERIFY_PATH, lineApiBase, profileFromVerifiedToken, pushOutcome, readBotInfo, readWebhookEndpoint, readWebhookTest,
  type Asked, type BotInfo, type BotMessage, type LineProfile, type PushOutcome, type WebhookEndpoint, type WebhookTest,
} from "@rm/platform/line";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import type { createAdminClient } from "@/lib/supabase/admin";

/** LINE's API (LINE_API_BASE_URL may point at a local stand-in for tests, nowhere else). */
const base = () => lineApiBase(process.env.LINE_API_BASE_URL);

/**
 * Who is calling from a shop's LIFF app: LINE verifies the ID token for that
 * shop's own LINE Login channel. Nothing from the token is trusted before.
 */
export async function verifyLineCustomer(admin: ReturnType<typeof createAdminClient>, tenantId: string, idToken: string): Promise<LineProfile> {
  const tenant = unwrap(await admin.from("tenants").select("line_login_channel_id, status").eq("id", tenantId).maybeSingle());
  const channelId = tenant?.line_login_channel_id;
  if (!channelId) throw ApiError.notFound("ร้านนี้ยังไม่ได้เชื่อม LINE");
  // A suspended or closed shop takes no new members.
  if (tenant.status !== "active" && tenant.status !== "trial") throw ApiError.notFound("ร้านนี้ไม่ได้เปิดรับสมาชิกตอนนี้");

  const res = await fetch(base() + LINE_VERIFY_PATH, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ id_token: idToken, client_id: channelId }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!res || res.status >= 500) throw new ApiError(502, "unavailable", "ติดต่อ LINE ไม่ได้ ลองอีกครั้ง");
  const profile = res.ok
    ? profileFromVerifiedToken(await res.json().catch(() => null), { channelId, nowSeconds: Math.floor(Date.now() / 1000) })
    : null;
  if (!profile) throw new ApiError(401, "unauthenticated", "ยืนยันตัวตนกับ LINE ไม่สำเร็จ เปิดหน้านี้ใหม่จาก LINE");
  return profile;
}

/** Push one message. The retry key makes a repeat of the same send harmless for 24 hours. */
export async function pushLineMessage(token: string, to: string, message: BotMessage, retryKey: string): Promise<PushOutcome> {
  const res = await fetch(`${base()}/v2/bot/message/push`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}`, "x-line-retry-key": retryKey },
    body: JSON.stringify({ to, messages: [message] }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!res) return pushOutcome(null);
  const body = res.ok ? null : ((await res.json().catch(() => null)) as { message?: string } | null);
  return pushOutcome(res.status, body?.message);
}

/** Answer a webhook event: free of charge, once, within a minute. Not retried: LINE takes no retry key here. */
export async function replyLineMessage(token: string, replyToken: string, message: BotMessage): Promise<void> {
  const res = await fetch(`${base()}/v2/bot/message/reply`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ replyToken, messages: [message] }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!res?.ok) console.error(JSON.stringify({ level: "warn", event: "line_reply_failed", status: res?.status ?? null }));
}

/* Rich menus. None of these uses the shop's message quota. */

/** Call LINE as the shop; null when it could not be reached. */
const asShop = (token: string, method: string, url: string, body?: BodyInit, type = "application/json") =>
  fetch(url, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": type } : {}) }, body, signal: AbortSignal.timeout(15_000) }).catch(() => null);

/** Pictures go to another host of LINE's (the local stand-in is one host). */
const uploadBase = () => base().replace("//api.line.me", "//api-data.line.me");

/** Make a menu with its picture; its id, or an error the owner can act on. */
export async function createRichMenu(token: string, menu: object, picture: Blob): Promise<string> {
  const refuse = (status?: number) => status === 401 || status === 403
    ? new ApiError(422, "rule_violation", "LINE ไม่รับ token ของร้าน ใส่ token ใหม่ที่หน้าเชื่อม LINE")
    : status === 429 ? new ApiError(429, "rate_limited", "ทำเมนู LINE บ่อยเกินไป รอสักครู่แล้วลองใหม่")
    : new ApiError(502, "unavailable", "LINE ไม่รับเมนูนี้ ลองอีกครั้ง");
  const made = await asShop(token, "POST", `${base()}/v2/bot/richmenu`, JSON.stringify(menu));
  const id = made?.ok ? ((await made.json().catch(() => null)) as { richMenuId?: string } | null)?.richMenuId : undefined;
  if (!id) throw refuse(made?.status);
  const drawn = await asShop(token, "POST", `${uploadBase()}/v2/bot/richmenu/${encodeURIComponent(id)}/content`, picture, "image/jpeg");
  if (!drawn?.ok) {
    await deleteRichMenu(token, id);
    throw refuse(drawn?.status);
  }
  return id;
}

/** True when it is gone, also when LINE never had it. */
export async function deleteRichMenu(token: string, id: string): Promise<boolean> {
  const res = await asShop(token, "DELETE", `${base()}/v2/bot/richmenu/${encodeURIComponent(id)}`);
  return res !== null && (res.ok || res.status === 404);
}

/** The menu of everyone without one of their own (null takes it away). */
export async function setDefaultRichMenu(token: string, id: string | null): Promise<boolean> {
  const res = id ? await asShop(token, "POST", `${base()}/v2/bot/user/all/richmenu/${encodeURIComponent(id)}`) : await asShop(token, "DELETE", `${base()}/v2/bot/user/all/richmenu`);
  return res !== null && (res.ok || (id === null && res.status === 404));
}

/** Give up to 500 people a menu, or take theirs away. LINE does it in the background. */
export async function linkRichMenu(token: string, id: string | null, userIds: string[]): Promise<boolean> {
  const res = await asShop(token, "POST", `${base()}/v2/bot/richmenu/bulk/${id ? "link" : "unlink"}`, JSON.stringify(id ? { richMenuId: id, userIds } : { userIds }));
  return Boolean(res?.ok);
}

/* Setting up the shop's OA. None of these uses the shop's message quota. */

/** Ask LINE with the shop's token: its answer read by `read`, a refused token, or no answer. */
async function ask<T>(res: Response | null, read: (body: unknown) => T | null): Promise<Asked<T>> {
  if (!res || res.status >= 500) return { kind: "unreachable" };
  if (res.status === 401 || res.status === 403) return { kind: "refused" };
  const value = res.ok ? read(await res.json().catch(() => null)) : null;
  return value === null ? { kind: "unreachable" } : { kind: "ok", value };
}

/** Who the token speaks for. Also how a pasted token is checked before it is kept. */
export const getBotInfo = async (token: string): Promise<Asked<BotInfo>> =>
  ask(await asShop(token, "GET", `${base()}/v2/bot/info`), readBotInfo);

export const getWebhookEndpoint = async (token: string): Promise<Asked<WebhookEndpoint>> =>
  ask(await asShop(token, "GET", `${base()}/v2/bot/channel/webhook/endpoint`), readWebhookEndpoint);

/** Point the OA's webhook at us. "Use webhook" stays as the owner left it: LINE offers no call for it. */
export async function setWebhookEndpoint(token: string, url: string): Promise<boolean> {
  const res = await asShop(token, "PUT", `${base()}/v2/bot/channel/webhook/endpoint`, JSON.stringify({ endpoint: url }));
  return Boolean(res?.ok);
}

/** LINE sends a signed test event to the address, so a wrong channel secret shows up here. Null: LINE did not answer. */
export async function testWebhookEndpoint(token: string, url: string): Promise<WebhookTest | null> {
  const res = await asShop(token, "POST", `${base()}/v2/bot/channel/webhook/test`, JSON.stringify({ endpoint: url }));
  if (!res || res.status === 401 || res.status === 403 || res.status >= 500) return null;
  return readWebhookTest(await res.json().catch(() => null));
}
