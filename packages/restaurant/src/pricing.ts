import type { Satang } from './money';
import type { OrderChannel } from './offline';

/**
 * Prices of one menu item for a branch. Dine-in is the base; takeaway and
 * delivery are already resolved by the database (branch_menu), falling back
 * to the base when the shop set none. Mirrors app.channel_price.
 */
export interface ChannelPrices {
  dineIn: Satang;
  takeaway?: Satang | null;
  delivery?: Satang | null;
}

/** Takeaway and delivery have their own prices; dine-in, QR and LINE pay the base. */
export function priceFor(prices: ChannelPrices, channel: OrderChannel): Satang {
  if (channel === 'takeaway') return prices.takeaway ?? prices.dineIn;
  if (channel === 'delivery') return prices.delivery ?? prices.dineIn;
  return prices.dineIn;
}

/** True when any channel costs something different from dine-in (worth showing). */
export const hasChannelPrices = (p: ChannelPrices): boolean =>
  (p.takeaway != null && p.takeaway !== p.dineIn) || (p.delivery != null && p.delivery !== p.dineIn);
