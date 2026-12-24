import "server-only";
import { tooManyMessage } from "@rm/platform/rate-limit";
import { ApiError } from "@/lib/api/errors";
import { rateLimitWait } from "@/lib/api/rate-limit";
import { unwrap } from "@/lib/api/route";
import { menuImageUrl, menuItemImage } from "@/lib/images/urls";
import { createAdminClient } from "@/lib/supabase/admin";
import { PREORDER_NOTICE_VERSION } from "../constants";
import { PlacePreorderBody, type PreorderDetails, type PreorderMenu, type PreorderMenuItem } from "../schema";

/*
 * The shop's own ordering link. Customers have no account, so these run as service_role: the
 * database functions apply every rule (times, prices, limits, consent); the routes rate-limit
 * per IP first, and ordering per phone here.
 */

type MenuRow = Omit<PreorderMenu, "shop" | "items"> & {
  shop: { name: string; theme: unknown; logoPath: string | null; coverPath: string | null };
  items: Array<PreorderMenuItem & { imagePath: string | null }>;
};

export async function getMenu(branchId: string): Promise<PreorderMenu> {
  const { shop, items, ...rest } = unwrap(await createAdminClient().rpc("preorder_menu", { p_branch: branchId })) as unknown as MenuRow;
  return {
    ...rest,
    shop: { name: shop.name, theme: shop.theme, logoUrl: shop.logoPath && menuImageUrl(shop.logoPath), coverUrl: shop.coverPath && menuImageUrl(shop.coverPath) },
    items: items.map(({ imagePath, ...i }) => ({ ...i, imageUrl: menuItemImage({ image_path: imagePath, image_url: i.imageUrl }) })),
  };
}

export async function place(branchId: string, body: PlacePreorderBody): Promise<{ token: string | null }> {
  const o = PlacePreorderBody.parse(body);
  // A filled honeypot gets a believable answer and orders nothing.
  if (o.website) return { token: null };
  const wait = await rateLimitWait([{ bucket: "preorder_phone", key: o.phone.replace(/^\+66/, "0") }]);
  if (wait > 0) throw new ApiError(429, "rate_limited", tooManyMessage(wait));
  return unwrap(await createAdminClient().rpc("place_preorder", {
    p_branch: branchId, p_id: o.id, p_mode: o.mode, p_at: o.wantedAt,
    p_items: o.items.map((i) => ({ id: i.id, menu_item_id: i.menuItemId, qty: i.qty, note: i.note ?? null, modifiers: i.modifierIds })),
    p_name: o.name, p_phone: o.phone, p_privacy_notice_version: PREORDER_NOTICE_VERSION, p_address: o.address, p_note: o.note,
  })) as unknown as { token: string };
}

export async function byToken(token: string): Promise<PreorderDetails> {
  const found = unwrap(await createAdminClient().rpc("preorder_by_token", { p_token: token })) as unknown as PreorderDetails | null;
  if (!found) throw ApiError.notFound("ไม่พบออร์เดอร์นี้");
  return found;
}

export async function cancelByToken(token: string): Promise<PreorderDetails> {
  return unwrap(await createAdminClient().rpc("cancel_preorder_by_token", { p_token: token })) as unknown as PreorderDetails;
}
