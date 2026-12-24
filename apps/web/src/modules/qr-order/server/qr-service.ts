import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import { menuItemImage } from "@/lib/images/urls";
import type { PlacedQrOrder, PlaceQrOrderBody, QrMenu, QrOrderLine, QrPromo, QrPromoResult } from "../schema";

type Db = SupabaseClient<Database>;

/*
 * Customer endpoints run without a login. The table's secret QR token is the
 * only credential; the qr_* database functions resolve it, check the table is
 * open, price everything from the menu and rate-limit ordering.
 */

export async function getQrMenu(db: Db, token: string): Promise<QrMenu> {
  const [menu, unreachable] = await Promise.all([
    db.rpc("qr_menu", { p_token: token }),
    db.rpc("qr_shop_unreachable", { p_token: token }), // only a hint: its failure must not hide the menu
  ]);
  return { ...toMenu(unwrap(menu) as unknown as MenuRow), shopUnreachable: unreachable.data === true };
}

type ItemRow = QrMenu["items"][number] & { imagePath: string | null };
type MenuRow = Omit<QrMenu, "items" | "soldOutItems"> & { items: ItemRow[]; soldOutItems: ItemRow[] };
function toMenu(menu: MenuRow): QrMenu {
  // Uploaded photos are stored as paths; customers get a link.
  const toItem = ({ imagePath, ...i }: ItemRow) => ({ ...i, imageUrl: menuItemImage({ image_path: imagePath, image_url: i.imageUrl }) });
  return { ...menu, items: menu.items.map(toItem), soldOutItems: menu.soldOutItems.map(toItem) };
}

/** The same page for staff to look at, by table instead of by its secret token. */
export async function previewTable(db: Db, branchId: string, tableId: string, part: "menu" | "orders" | "promo") {
  // The function is STABLE, so PostgREST runs it in a read-only transaction.
  const data = unwrap(await db.rpc("customer_view_table", { p_branch: branchId, p_table: tableId, p_part: part }));
  return part === "menu" ? toMenu(data as unknown as MenuRow) : data;
}

export async function getQrOrders(db: Db, token: string): Promise<QrOrderLine[]> {
  return unwrap(await db.rpc("qr_session_orders", { p_token: token })) as unknown as QrOrderLine[];
}

export async function placeQrOrder(db: Db, token: string, body: PlaceQrOrderBody) {
  const result = unwrap(
    await db.rpc("qr_place_order", {
      p_token: token,
      p_order_id: body.orderId,
      p_items: body.items.map((i) => ({
        id: i.id, menu_item_id: i.menuItemId, qty: i.qty, note: i.note ?? null, modifiers: i.modifierIds,
      })),
      p_note: body.note ?? undefined,
    }),
  );
  return result as unknown as PlacedQrOrder;
}

export async function getQrPromo(db: Db, token: string): Promise<QrPromo> {
  return unwrap(await db.rpc("qr_promo", { p_token: token })) as unknown as QrPromo;
}

/** Enter a code (null removes it). A refused code is a normal answer: the database counts it. */
export async function setQrPromoCode(db: Db, token: string, code: string | null): Promise<QrPromoResult> {
  return unwrap(await db.rpc("qr_set_promo_code", { p_token: token, p_code: code as string /* null removes it */ })) as unknown as QrPromoResult;
}
