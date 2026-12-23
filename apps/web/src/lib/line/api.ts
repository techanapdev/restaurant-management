import "server-only";
import { LINE_VERIFY_PATH, lineApiBase, profileFromVerifiedToken, pushOutcome, type BotMessage, type LineProfile, type PushOutcome } from "@rm/platform/line";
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
