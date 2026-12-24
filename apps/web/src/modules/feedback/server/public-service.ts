import "server-only";
import { unwrap } from "@/lib/api/route";
import { menuImageUrl } from "@/lib/images/urls";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AnswerBody, FeedbackPage } from "../schema";

/*
 * Customers have no account, so these run as service_role: the receipt's secret code is the only
 * credential, and the database functions check it. The routes rate-limit per IP first.
 */

type PageRow = Omit<FeedbackPage, "shop"> & { shop: { name: string; theme: unknown; logoPath: string | null; coverPath: string | null } };

export async function getFeedbackPage(token: string): Promise<FeedbackPage> {
  const { shop, ...rest } = unwrap(await createAdminClient().rpc("feedback_page", { p_token: token })) as unknown as PageRow;
  return { ...rest, shop: { name: shop.name, theme: shop.theme, logoUrl: shop.logoPath && menuImageUrl(shop.logoPath), coverUrl: shop.coverPath && menuImageUrl(shop.coverPath) } };
}

export async function answer(token: string, body: AnswerBody): Promise<{ sent: true }> {
  unwrap(await createAdminClient().rpc("leave_feedback", { p_token: token, p_score: body.score, p_comment: body.comment }));
  return { sent: true };
}
