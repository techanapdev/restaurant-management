import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fromHeader, postEmail, unsubscribeHeaders } from "@rm/platform/email";
import type { PostKind } from "@rm/platform/line";
import type { Segment } from "@rm/platform/segment";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { deliverEmails, type EmailRound } from "@/lib/email/deliver";
import { addressHash, oneClickUrl, stopToken, stopUrl, tokenHash } from "@/lib/email/links";
import { emailReady, emailSender } from "@/lib/email/sender";
import { emailShop } from "@/lib/email/shop";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SendStatus } from "@/modules/line/schema";

type Db = SupabaseClient<Database>;

const BATCH = 24;

/* Posts as emails, in rounds like LINE: the database decides who gets one (agreed to email, address confirmed). */
export async function postEmailStatus(db: Db, postId: string, segment: Segment): Promise<SendStatus> {
  const status = unwrap(await db.rpc("email_post_status", { p_post: postId, p_segment: segment as never })) as unknown as Omit<SendStatus, "connected">;
  return { ...status, connected: emailReady() };
}

const notSetUp = () => new ApiError(422, "rule_violation", "ยังไม่ได้ตั้งค่าการส่งอีเมล");

export async function queuePostEmail(db: Db, postId: string, segment: Segment) {
  if (!emailReady()) throw notSetUp();
  return { queued: unwrap(await db.rpc("queue_email_post", { p_post: postId, p_segment: segment as never })) };
}

export async function sendPostEmail(db: Db, postId: string, retryFailed: boolean): Promise<EmailRound> {
  const sender = emailSender();
  if (!sender) throw notSetUp();
  // As the signed-in owner: refused unless they manage this shop's promotions.
  const batch = unwrap(await db.rpc("take_email_post", { p_post: postId, p_limit: BATCH, p_retry_failed: retryFailed })) as unknown as
    { tenantId: string; kind: PostKind; title: string; body: string | null; sends: string[] };
  if (batch.sends.length === 0) return { sent: 0, failed: 0, more: false, stopped: null };

  // The addresses are readable only by the service role, and only after the check above.
  const admin = createAdminClient();
  const [shop, line, found] = await Promise.all([
    emailShop(admin, batch.tenantId),
    admin.from("line_settings").select("liff_id").eq("tenant_id", batch.tenantId).maybeSingle(),
    admin.rpc("email_post_recipients", { p_sends: batch.sends }),
  ]);
  const people = (unwrap(found) as unknown as Array<{ id: string; customerId: string; email: string }>)
    .map((p) => ({ ...p, stop: stopToken(p.customerId, p.email) }));
  const post = { ...batch, liffId: unwrap(line)?.liff_id };
  if (people.length > 0) {
    unwrap(await admin.rpc("save_email_links", {
      p_links: people.map((p) => ({ hash: tokenHash(p.stop), customerId: p.customerId, addressHash: addressHash(p.email) })) as never,
    }));
  }
  const { results, stopped } = await deliverEmails(sender, people.map((p) => ({
    id: p.id,
    email: {
      ...postEmail(shop, post, { stop: stopUrl(p.stop) }), from: fromHeader(shop.name, sender.address), to: p.email,
      headers: unsubscribeHeaders(oneClickUrl(p.stop)), key: `post-${p.id}`, tags: { send: p.id },
    },
  })));
  const left = new Set(people.map((p) => p.id));
  results.push(...batch.sends.filter((id) => !left.has(id)).map((id) => ({ id, status: "skipped" as const, error: null })));
  unwrap(await admin.rpc("finish_email_post", { p_results: results as never }));
  return {
    sent: results.filter((r) => r.status === "sent").length, failed: results.filter((r) => r.status === "failed").length,
    more: !stopped && batch.sends.length === BATCH, stopped,
  };
}
