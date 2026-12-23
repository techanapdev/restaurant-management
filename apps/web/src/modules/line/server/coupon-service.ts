import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { couponMessage } from "@rm/platform/line";
import type { Segment } from "@rm/platform/segment";
import { unwrap } from "@/lib/api/route";
import { deliverBatch, roundOf, type SendRound } from "@/lib/line/deliver";
import { lineSender } from "@/lib/line/shop";
import { createAdminClient } from "@/lib/supabase/admin";
import { offerNotes, offerText } from "../lib/offer";
import type { LineSendStatus, Offer } from "../schema";

type Db = SupabaseClient<Database>;

const BATCH = 30;

/*
 * Coupons as LINE messages. The database decides who may get one (consent) and
 * who may send (promo.manage); here we only deliver what it hands out and report
 * back. The browser asks for rounds until none are left, so no job runner is needed
 * and closing the page only pauses the sending.
 */

export async function couponStatus(db: Db, promotionId: string, segment: Segment): Promise<LineSendStatus> {
  return unwrap(await db.rpc("line_coupon_status", { p_promotion: promotionId, p_segment: segment as never })) as unknown as LineSendStatus;
}

export async function queueCoupons(db: Db, promotionId: string, segment: Segment) {
  return { queued: unwrap(await db.rpc("queue_line_coupons", { p_promotion: promotionId, p_segment: segment as never })) };
}

export async function sendCoupons(db: Db, promotionId: string, retryFailed: boolean): Promise<SendRound> {
  if (retryFailed) unwrap(await db.rpc("retry_line_coupons", { p_promotion: promotionId }));
  // As the signed-in owner: refused unless they manage this shop's promotions.
  const batch = unwrap(await db.rpc("take_line_coupons", { p_promotion: promotionId, p_limit: BATCH })) as unknown as
    Offer & { tenantId: string; endsAt: string | null; sends: Array<{ id: string; to: string; code: string }> };
  if (batch.sends.length === 0) return { sent: 0, failed: 0, more: false, stopped: null };

  // The token is readable only by the service role, and only after the check above.
  const admin = createAdminClient();
  const [{ token: secret, look }, line] = await Promise.all([
    lineSender(admin, batch.tenantId),
    db.from("line_settings").select("liff_id").eq("tenant_id", batch.tenantId).maybeSingle(),
  ]);
  const liffId = unwrap(line)?.liff_id;
  const offer = { ...batch, value: Number(batch.value), minSubtotal: Number(batch.minSubtotal), maxDiscount: batch.maxDiscount === null ? null : Number(batch.maxDiscount) };
  const notes = [...offerNotes(offer, batch.endsAt), ...(liffId ? ["ไม่อยากรับข่าวสาร ปิดได้ในหน้าสมาชิก"] : [])];

  const { results, stopped } = await deliverBatch(secret, batch.sends, (s) =>
    couponMessage(look, { name: batch.promotion, code: s.code, offer: offerText(offer), notes, liffId }));
  unwrap(await admin.rpc("finish_line_coupons", { p_results: results as never }));
  return roundOf(results, stopped, batch.sends.length === BATCH);
}
