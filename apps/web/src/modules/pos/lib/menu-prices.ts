import { baht, type ChannelPrices } from "@rm/restaurant";
import type { PosMenu } from "../schema";

/** Baht prices from the branch menu as satang per channel. */
export function menuItemPrices(i: Pick<PosMenu["items"][number], "price" | "takeawayPrice" | "deliveryPrice">): ChannelPrices {
  return {
    dineIn: baht(i.price),
    takeaway: i.takeawayPrice == null ? null : baht(i.takeawayPrice),
    delivery: i.deliveryPrice == null ? null : baht(i.deliveryPrice),
  };
}

/** The whole menu in its usual order, sold-out dishes in their place (they are shown, not sold). */
export function withSoldOut(menu: PosMenu): PosMenu["items"] {
  if (!menu.soldOutItems?.length) return menu.items;
  return [...menu.items, ...menu.soldOutItems].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
}
