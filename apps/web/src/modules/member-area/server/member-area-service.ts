import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { postMessage, type PostKind } from "@rm/platform/line";
import type { Segment } from "@rm/platform/segment";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import { deliverBatch, roundOf, type SendRound } from "@/lib/line/deliver";
import { lineSender } from "@/lib/line/shop";
import { createAdminClient } from "@/lib/supabase/admin";
import type { LineSendStatus } from "@/modules/line/schema";
import type { MemberAreaPage, NewRewardBody, PostBody, RewardBody } from "../schema";
import type { z } from "zod";

type Db = SupabaseClient<Database>;
type PostInput = z.output<typeof PostBody>;

const BATCH = 30;

/* What the shop puts on its members' page: rewards for points, and posts. Written through RLS (promo.manage). */

export async function getMemberAreaPage(db: Db, tenantId: string): Promise<MemberAreaPage> {
  const [rewards, redemptions, posts, menuItems] = await Promise.all([
    db.from("rewards").select("id, promotion_id, points, stock, active").eq("tenant_id", tenantId).order("points").then(rows),
    db.from("reward_redemptions").select("promotion_id").eq("tenant_id", tenantId).then(rows),
    db.from("member_posts").select("id, kind, title, body, menu_item_id, ends_at, active, created_at").eq("tenant_id", tenantId)
      .order("created_at", { ascending: false }).limit(100).then(rows),
    db.from("menu_items").select("id, name").eq("tenant_id", tenantId).eq("active", true).order("name").then(rows),
  ]);
  return {
    rewards: rewards.map((r) => ({
      id: r.id, promotionId: r.promotion_id, points: r.points, stock: r.stock, active: r.active,
      redeemed: redemptions.filter((x) => x.promotion_id === r.promotion_id).length,
    })),
    posts: posts.map((p) => ({
      id: p.id, kind: p.kind as PostKind, title: p.title, body: p.body, menuItemId: p.menu_item_id, endsAt: p.ends_at, active: p.active, createdAt: p.created_at,
    })),
    menuItems,
  };
}

export async function createReward(db: Db, tenantId: string, { promotionId, ...b }: NewRewardBody) {
  const { data, error } = await db.from("rewards").insert({ tenant_id: tenantId, promotion_id: promotionId, ...b }).select("id").single();
  if (error?.code === "23505") throw new ApiError(422, "rule_violation", "คูปองนี้เป็นของรางวัลอยู่แล้ว");
  return unwrap({ data, error });
}
export async function updateReward(db: Db, rewardId: string, body: RewardBody) {
  const row = unwrap(await db.from("rewards").update(body).eq("id", rewardId).select("id").maybeSingle());
  if (!row) throw ApiError.notFound("ไม่พบของรางวัล");
  return row;
}

const columns = (b: PostInput) => ({ kind: b.kind, title: b.title, body: b.body || null, menu_item_id: b.menuItemId, ends_at: b.endsAt, active: b.active });

export async function createPost(db: Db, tenantId: string, body: PostInput) {
  return unwrap(await db.from("member_posts").insert({ tenant_id: tenantId, ...columns(body) }).select("id").single());
}
export async function updatePost(db: Db, postId: string, body: PostInput) {
  const row = unwrap(await db.from("member_posts").update(columns(body)).eq("id", postId).select("id").maybeSingle());
  if (!row) throw ApiError.notFound("ไม่พบประกาศ");
  return row;
}
export async function deletePost(db: Db, postId: string) {
  const row = unwrap(await db.from("member_posts").delete().eq("id", postId).select("id").maybeSingle());
  if (!row) throw ApiError.notFound("ไม่พบประกาศ");
  return row;
}

/* Posts as LINE messages, in rounds like coupons: the database decides who gets one. */
export async function postStatus(db: Db, postId: string, segment: Segment): Promise<LineSendStatus> {
  return unwrap(await db.rpc("line_post_status", { p_post: postId, p_segment: segment as never })) as unknown as LineSendStatus;
}
export async function queuePost(db: Db, postId: string, segment: Segment) {
  return { queued: unwrap(await db.rpc("queue_line_post", { p_post: postId, p_segment: segment as never })) };
}
export async function sendPost(db: Db, postId: string, retryFailed: boolean): Promise<SendRound> {
  // As the signed-in owner: refused unless they manage this shop's promotions.
  const batch = unwrap(await db.rpc("take_line_post", { p_post: postId, p_limit: BATCH, p_retry_failed: retryFailed })) as unknown as
    { tenantId: string; kind: PostKind; title: string; body: string | null; sends: Array<{ id: string; to: string }> };
  if (batch.sends.length === 0) return { sent: 0, failed: 0, more: false, stopped: null };

  // The token is readable only by the service role, and only after the check above.
  const admin = createAdminClient();
  const [{ token, look }, line] = await Promise.all([
    lineSender(admin, batch.tenantId),
    admin.from("line_settings").select("liff_id").eq("tenant_id", batch.tenantId).maybeSingle(),
  ]);
  const message = postMessage(look, { ...batch, liffId: unwrap(line)?.liff_id });
  const { results, stopped } = await deliverBatch(token, batch.sends, () => message);
  unwrap(await admin.rpc("finish_line_post", { p_results: results as never }));
  return roundOf(results, stopped, batch.sends.length === BATCH);
}
