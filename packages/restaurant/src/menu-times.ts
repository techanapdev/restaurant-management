/** When a dish is sold: ISO days (Monday 1 to Sunday 7) and shop times, "HH:MM". */
export interface SaleTime {
  days: number[];
  start: string;
  /** At or before `start`: until that time the next day (equal: the whole day). */
  end: string;
}

const DAYS = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];

/** Making a formatter is slow, and pages ask about every dish for every time. */
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const known = formatters.get(timeZone);
  if (known) return known;
  const made = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  formatters.set(timeZone, made);
  return made;
}

/** Weekday and time on the shop's clock. */
function shopClock(at: Date, timeZone: string): { day: number; time: string } {
  const parts = formatterFor(timeZone).formatToParts(at);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { day: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(part('weekday')) + 1, time: `${part('hour')}:${part('minute')}` };
}

/** Whether a dish is sold at that moment; null or no times means always. Mirrors app.on_sale. */
export function onSaleAt(times: readonly SaleTime[] | null | undefined, at: Date, timeZone: string): boolean {
  if (!times) return true;
  const { day, time } = shopClock(at, timeZone);
  const yesterday = ((day + 5) % 7) + 1;
  return times.some(({ days, start, end }) => {
    const overnight = end <= start;
    return (days.includes(day) && time >= start && (overnight || time < end)) || (overnight && time < end && days.includes(yesterday));
  });
}

/** "ทุกวัน", "จ.–ศ.", "ส. อา." */
export function daysText(days: readonly number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  if (sorted.length === 7) return 'ทุกวัน';
  const first = sorted[0];
  const last = sorted.at(-1);
  if (first === undefined || last === undefined) return '';
  if (sorted.length > 2 && last - first === sorted.length - 1) return `${DAYS[first - 1]}–${DAYS[last - 1]}`;
  return sorted.map((d) => DAYS[d - 1]).join(' ');
}

/** "06:00–11:00", "จ.–ศ. 11:00–14:00", "ส. อา. ทั้งวัน" */
export function saleTimeText({ days, start, end }: SaleTime): string {
  const hours = start === end ? (start === '00:00' ? 'ทั้งวัน' : `${start} ถึง ${end} วันถัดไป`) : `${start}–${end}`;
  return days.length === 7 && hours !== 'ทั้งวัน' ? hours : `${daysText(days)} ${hours}`;
}

export const saleTimesText = (times: readonly SaleTime[]): string => times.map(saleTimeText).join(', ');

export interface MenuTimeCover extends SaleTime {
  categoryIds: string[];
  itemIds: string[];
}

/** A dish's times: its own, or else its category's (null: always sold). Mirrors the branch_menu view. */
export function timesOfDish<T extends MenuTimeCover>(dish: { id: string; categoryId: string | null }, times: readonly T[]): T[] | null {
  const own = times.filter((t) => t.itemIds.includes(dish.id));
  if (own.length > 0) return own;
  const shared = times.filter((t) => dish.categoryId !== null && t.categoryIds.includes(dish.categoryId));
  return shared.length > 0 ? shared : null;
}
