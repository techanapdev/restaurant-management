import type { Satang } from './money';
import type { ChannelPrices } from './pricing';

/** Changing the price of many dishes at once: up or down by a percentage or an amount, or to one price. */
export interface PriceRule {
  /** Which price; `all` is dine-in plus the takeaway and delivery prices a dish has of its own. */
  target: 'all' | 'dineIn' | 'takeaway' | 'delivery';
  how: 'percent' | 'amount' | 'set';
  /** Percent, or satang; negative lowers the price. */
  value: number;
  /** Round to the nearest this many baht; 0 keeps the satang. */
  roundTo: 0 | 1 | 5 | 10;
}

function changed(price: Satang, { how, value, roundTo }: PriceRule): Satang {
  const raw = how === 'set' ? value : how === 'amount' ? price + value : price + (price * value) / 100;
  const step = how === 'set' || roundTo === 0 ? 1 : roundTo * 100;
  return Math.max(0, Math.round(raw / step) * step) as Satang;
}

/** A dish's prices after the rule. A channel without its own price follows dine-in and is given one only when it is the target. */
export function applyPriceRule(prices: ChannelPrices, rule: PriceRule): ChannelPrices {
  const own = (key: 'takeaway' | 'delivery'): Satang | null => {
    const now = prices[key] ?? null;
    if (rule.target === key) return changed(now ?? prices.dineIn, rule);
    return rule.target === 'all' && now !== null ? changed(now, rule) : now;
  };
  return {
    dineIn: rule.target === 'all' || rule.target === 'dineIn' ? changed(prices.dineIn, rule) : prices.dineIn,
    takeaway: own('takeaway'),
    delivery: own('delivery'),
  };
}
