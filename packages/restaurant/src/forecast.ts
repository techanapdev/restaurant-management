import { addDaysTo } from './shifts';
import { baht, roundSatang, type Satang } from './money';
import { center, displayWidth, pad } from './ticket';

/** One past day of a branch, as the database returns it. Baht. */
export interface HistoryDay {
  day: string;
  /** Paid bills before VAT, after discounts. */
  sales: number;
  bills: number;
}

export interface DishHistory {
  id: string;
  name: string;
  category: string | null;
  /** Dishes ordered per day; days with none are left out. */
  days: Record<string, number>;
}

export interface RecipeNeed {
  id: string;
  name: string;
  unit: string;
  /** Null when the branch doesn't track it. */
  onHand: number | null;
  /** Amount in one dish, by dish. */
  perDish: Record<string, number>;
}

export interface SalesHistory {
  days: HistoryDay[];
  dishes: DishHistory[];
  /** Null without the stock add-on, or for someone who may not see stock. */
  ingredients: RecipeNeed[] | null;
}

export interface DishForecast {
  id: string;
  name: string;
  category: string | null;
  /** Average, not rounded: see `portions`. */
  expected: number;
  /** The most sold on one of the days it is based on. */
  most: number;
}

export interface Forecast {
  /** weekday: the same day of earlier weeks. recent: the latest open days, until there are two of the same weekday. */
  basis: 'weekday' | 'recent';
  /** The days it is based on, latest first. */
  from: string[];
  sales: Satang;
  bills: number;
  dishes: DishForecast[];
}

/** Weeks to look back for the same weekday; the latest counts most. */
const SAME_DAYS = 4;
const RECENT_DAYS = 7;
/** Fewer open days than this say nothing yet. */
export const MIN_OPEN_DAYS = 3;
/** Days of history a forecast and its check on past days can use. */
export const HISTORY_DAYS = 84;

const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** The open days before `known` a forecast for `day` is based on, latest first. Null when there are too few. */
function basisDays(open: readonly string[], day: string, known: string): { basis: Forecast['basis']; days: string[] } | null {
  const before = open.filter((d) => d < known).sort().reverse();
  if (before.length < MIN_OPEN_DAYS) return null;
  const same = before.filter((d) => weekday(d) === weekday(day)).slice(0, SAME_DAYS);
  return same.length >= 2 ? { basis: 'weekday', days: same } : { basis: 'recent', days: before.slice(0, RECENT_DAYS) };
}

/** 4, 3, 2, 1 for the same weekday; the same for recent days (they already are a mix of weekdays). */
const weightOf = (basis: Forecast['basis'], index: number) => (basis === 'weekday' ? SAME_DAYS - index : 1);

function average(values: ReadonlyArray<{ value: number; weight: number }>): number {
  const weight = values.reduce((n, v) => n + v.weight, 0);
  return weight === 0 ? 0 : values.reduce((n, v) => n + v.value * v.weight, 0) / weight;
}

/** What to expect on `day`, from days before `known` (today: a day still going on would pull it down). */
export function forecastDay(history: Pick<SalesHistory, 'days' | 'dishes'>, day: string, known: string): Forecast | null {
  const byDay = new Map(history.days.map((d) => [d.day, d]));
  // A day without a sale is a day off, not a bad day.
  const base = basisDays(history.days.filter((d) => d.sales > 0).map((d) => d.day), day, known);
  if (!base) return null;
  const { basis, days } = base;
  const over = (value: (d: string) => number, since = '') =>
    average(days.map((d, i) => ({ d, weight: weightOf(basis, i) })).filter(({ d }) => d >= since).map(({ d, weight }) => ({ value: value(d), weight })));

  const dishes = history.dishes.flatMap((dish): DishForecast[] => {
    // Days before a new dish was on the menu say nothing about it.
    const first = Object.keys(dish.days).sort()[0];
    if (first === undefined) return [];
    const expected = over((d) => dish.days[d] ?? 0, first);
    return expected > 0 ? [{ id: dish.id, name: dish.name, category: dish.category, expected, most: Math.max(...days.map((d) => dish.days[d] ?? 0)) }] : [];
  });
  return {
    basis, from: days, sales: roundSatang(over((d) => baht(byDay.get(d)!.sales))), bills: Math.round(over((d) => byDay.get(d)!.bills)),
    dishes: dishes.sort((a, b) => b.expected - a.expected || a.name.localeCompare(b.name, 'th')),
  };
}

/** Whole portions to prepare: rounded up, `percent` more or less than usual. */
export const portions = (expected: number, percent = 0): number => Math.ceil(Number((expected * (1 + percent / 100)).toFixed(6)));
export const scaled = (sales: Satang, percent: number): Satang => roundSatang(sales * (1 + percent / 100));

export interface IngredientForecast {
  id: string;
  name: string;
  unit: string;
  need: number;
  onHand: number | null;
  /** Still to buy; null when the branch doesn't track it. */
  short: number | null;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** What the expected dishes use, by their recipes; what is short comes first. */
export function ingredientNeeds(ingredients: readonly RecipeNeed[], dishes: readonly DishForecast[], percent = 0): IngredientForecast[] {
  return ingredients
    .map((g) => {
      const need = round3(dishes.reduce((n, d) => n + portions(d.expected, percent) * (g.perDish[d.id] ?? 0), 0));
      return { id: g.id, name: g.name, unit: g.unit, need, onHand: g.onHand, short: g.onHand === null ? null : round3(Math.max(0, need - Math.max(0, g.onHand))) };
    })
    .filter((g) => g.need > 0)
    .sort((a, b) => Number((b.short ?? 0) > 0) - Number((a.short ?? 0) > 0) || a.name.localeCompare(b.name, 'th'));
}

/** How far this way of guessing sales was off on the last days, as a whole percentage of what was sold. Null until 5 days can be checked. */
export function pastError(history: Pick<SalesHistory, 'days'>, known: string, days = 14): { percent: number; days: number } | null {
  let off = 0, sold = 0, checked = 0;
  for (const actual of history.days) {
    if (actual.day >= known || actual.day < addDaysTo(known, -days) || actual.sales <= 0) continue;
    const guess = forecastDay({ days: history.days, dishes: [] }, actual.day, actual.day);
    if (!guess) continue;
    off += Math.abs(guess.sales - baht(actual.sales));
    sold += baht(actual.sales);
    checked++;
  }
  return checked >= 5 ? { percent: Math.round((off / sold) * 100), days: checked } : null;
}

/** The prep list for a slip printer. */
export function formatPrepList(title: string, groups: ReadonlyArray<{ name: string; lines: ReadonlyArray<{ name: string; amount: string }> }>, width = 48): string {
  const rule = '-'.repeat(width);
  const line = (l: { name: string; amount: string }) =>
    displayWidth(l.name) + displayWidth(l.amount) + 5 <= width ? pad(`[ ] ${l.name}`, l.amount, width) : `[ ] ${l.name}\n${pad('', l.amount, width)}`;
  return [center('รายการเตรียมของ', width), center(title, width), ...groups.flatMap((g) => [rule, g.name, ...g.lines.map(line)]), rule].join('\n');
}
