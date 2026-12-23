import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { couponMessage, type PushOutcome } from "@rm/platform/line";
import { resolveTheme } from "@rm/platform/tenancy";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { menuImageUrl } from "@/lib/images/urls";
import { pushLineMessage } from "@/lib/line/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { offerNotes, offerText } from "../lib/offer";
import type { LineCouponStatus, Offer, SendRound } from "../schema";

type Db = SupabaseClient<Database>;

const BATCH = 30;
const PARALLEL = 10;
const TRIES = 2;

/*
 * Coupons as LINE messages. The database decides who may get one (consent) and
 * who may send (promo.manage); here we only deliver what it hands out and report
 * back. The browser asks for rounds until none are left, so no job runner is needed
 * and closing the page only pauses the sending.
 */

export async function couponStatus(db: Db, promotionId: string): Promise<LineCouponStatus> {
  return unwrap(await db.rpc("line_coupon_status", { p_promotion: promotionId })) as unknown as LineCouponStatus;
}

export async function queueCoupons(db: Db, promotionId: string) {
  return { queued: unwrap(await db.rpc("queue_line_coupons", { p_promotion: promotionId })) };
}

export async function sendCoupons(db: Db, promotionId: string, retryFailed: boolean): Promise<SendRound> {
  if (retryFailed) unwrap(await db.rpc("retry_line_coupons", { p_promotion: promotionId }));
  // As the signed-in owner: refused unless they manage this shop's promotions.
  const batch = unwrap(await db.rpc("take_line_coupons", { p_promotion: promotionId, p_limit: BATCH })) as unknown as
    Offer & { tenantId: string; endsAt: string | null; sends: Array<{ id: string; to: string; code: string }> };
  if (batch.sends.length === 0) return { sent: 0, failed: 0, more: false, stopped: null };

  // The token is readable only by the service role, and only after the check above.
  const admin = createAdminClient();
  const [token, tenant, line] = await Promise.all([
    admin.rpc("line_message_token", { p_tenant: batch.tenantId }),
    admin.from("tenants").select("name, theme, logo_path").eq("id", batch.tenantId).single(),
    db.from("line_settings").select("liff_id").eq("tenant_id", batch.tenantId).maybeSingle(),
  ]);
  const shop = unwrap(tenant);
  if (!shop) throw ApiError.notFound("ไม่พบร้าน");
  const secret = unwrap(token);
  const look = { shopName: shop.name, logoUrl: shop.logo_path && menuImageUrl(shop.logo_path), color: resolveTheme(shop.theme).primary };
  const liffId = unwrap(line)?.liff_id;
  const offer = { ...batch, value: Number(batch.value), minSubtotal: Number(batch.minSubtotal), maxDiscount: batch.maxDiscount === null ? null : Number(batch.maxDiscount) };
  const notes = [...offerNotes(offer, batch.endsAt), ...(liffId ? ["ไม่อยากรับข่าวสาร ปิดได้ในหน้าสมาชิก"] : [])];

  let stopped: SendRound["stopped"] = secret ? null : "token";
  const results: Array<{ id: string; status: "sent" | "failed" | "queued"; error: string | null }> = [];
  const queue = [...batch.sends];
  const worker = async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      if (stopped || !secret) {
        results.push({ id: s.id, status: "queued", error: null });
        continue;
      }
      const message = couponMessage(look, { name: batch.promotion, code: s.code, offer: offerText(offer), notes, liffId });
      let outcome: PushOutcome = { kind: "retry", error: "not_tried" };
      for (let n = 0; n < TRIES && outcome.kind === "retry"; n++) {
        if (n > 0) await new Promise((r) => setTimeout(r, 500));
        outcome = await pushLineMessage(secret, s.to, message, s.id);
      }
      if (outcome.kind === "stop") {
        stopped = outcome.reason;
        results.push({ id: s.id, status: "queued", error: null });
      } else {
        results.push({ id: s.id, status: outcome.kind === "sent" ? "sent" : "failed", error: outcome.kind === "sent" ? null : outcome.error });
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  unwrap(await admin.rpc("finish_line_coupons", { p_results: results }));
  return {
    sent: results.filter((r) => r.status === "sent").length,
    failed: results.filter((r) => r.status === "failed").length,
    more: !stopped && batch.sends.length === BATCH,
    stopped,
  };
}
