/**
 * Which dishes to push, reprice, rework or drop (menu engineering, Kasavana and Smith): each dish is
 * compared with the rest of the same menu by how often it is ordered and by what a plate earns.
 * Money in baht, as the API gives it.
 */
export type DishClass = 'star' | 'plowhorse' | 'puzzle' | 'dog';

export interface SoldDish { name: string; qty: number; sales: number }
export interface DishStanding {
  name: string;
  qty: number;
  sales: number;
  /** What a plate costs in ingredients, and earns after them; null when the recipe is not priced. */
  cost: number | null;
  margin: number | null;
  /** Percent of the price that goes to ingredients. */
  foodCostPercent: number | null;
  /** Percent more or fewer sold than in the period before; null when it was hardly sold then. */
  change: number | null;
  class: DishClass | null;
}

/** A dish is popular from 70% of an even share, the usual line. */
const POPULAR = 0.7;
/** Fewer than this many sold before says nothing about a trend. */
const ENOUGH = 10;
const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

export function menuEngineering(now: readonly SoldDish[], before: readonly SoldDish[], costs: ReadonlyMap<string, number>): DishStanding[] {
  const sold = now.filter((d) => d.qty > 0);
  const previous = new Map(before.map((d) => [d.name, d.qty]));
  const priced = sold.flatMap((d) => (costs.has(d.name) ? [{ ...d, margin: d.sales / d.qty - costs.get(d.name)! }] : []));
  const pricedQty = priced.reduce((n, d) => n + d.qty, 0);
  // Dishes are only ranked against others whose cost is known too.
  const popularFrom = priced.length === 0 ? 0 : (pricedQty / priced.length) * POPULAR;
  const usualMargin = pricedQty === 0 ? 0 : priced.reduce((n, d) => n + d.margin * d.qty, 0) / pricedQty;
  const margins = new Map(priced.map((d) => [d.name, d.margin]));
  return sold
    .map((d): DishStanding => {
      const margin = margins.get(d.name) ?? null;
      const was = previous.get(d.name) ?? 0;
      const popular = d.qty >= popularFrom;
      return {
        name: d.name, qty: d.qty, sales: round(d.sales), cost: costs.get(d.name) ?? null,
        margin: margin === null ? null : round(margin),
        foodCostPercent: margin === null || d.sales === 0 ? null : round((costs.get(d.name)! / (d.sales / d.qty)) * 100, 1),
        change: was < ENOUGH ? null : round(((d.qty - was) / was) * 100, 1),
        // One dish has nothing to be compared with.
        class: margin === null || priced.length < 2 ? null : margin >= usualMargin ? (popular ? 'star' : 'puzzle') : popular ? 'plowhorse' : 'dog',
      };
    })
    .sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name, 'th'));
}
