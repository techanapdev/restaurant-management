/** First payments falling due in a month ("2027-01"), in baht. */
export interface FirstDue {
  month: string;
  /** Charged to a saved card by itself. */
  auto: number;
  /** The shop has to pay it. */
  manual: number;
  /** Shops still on trial: only if they stay. */
  trial: number;
}

const nextMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};

/**
 * Expected cash-in for `count` months from `from`. Plans are paid monthly, so a shop counts in the
 * month its next payment falls due and in every month after it. Assumes nobody leaves or changes plan.
 */
export function cashForecast(first: readonly FirstDue[], from: string, count: number): FirstDue[] {
  const out: FirstDue[] = [];
  for (let month = from, i = 0; i < count; i++, month = nextMonth(month)) {
    const due = first.filter((f) => f.month <= month);
    const sum = (k: 'auto' | 'manual' | 'trial') => due.reduce((n, f) => n + Number(f[k]), 0);
    out.push({ month, auto: sum('auto'), manual: sum('manual'), trial: sum('trial') });
  }
  return out;
}
