/** First payments falling due in a month ("2027-01"), in baht. */
export interface FirstDue {
  month: string;
  /** Paid once a year, not every month. */
  yearly: boolean;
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

const monthsApart = (a: string, b: string) => {
  const n = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5));
  return n(b) - n(a);
};

/**
 * Expected cash-in for `count` months from `from`. A shop counts in the month its next payment
 * falls due and in every month after it, or once every 12 months when it pays yearly. Assumes nobody leaves or changes plan.
 */
export function cashForecast(first: readonly FirstDue[], from: string, count: number): Array<Omit<FirstDue, 'yearly'>> {
  const out: Array<Omit<FirstDue, 'yearly'>> = [];
  for (let month = from, i = 0; i < count; i++, month = nextMonth(month)) {
    const due = first.filter((f) => f.month <= month && (!f.yearly || monthsApart(f.month, month) % 12 === 0));
    const sum = (k: 'auto' | 'manual' | 'trial') => due.reduce((n, f) => n + Number(f[k]), 0);
    out.push({ month, auto: sum('auto'), manual: sum('manual'), trial: sum('trial') });
  }
  return out;
}
