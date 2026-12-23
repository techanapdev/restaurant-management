import { describe, expect, it } from 'vitest';
import { cashForecast } from './forecast';

describe('cashForecast', () => {
  it('counts a shop from its first due month on, over the new year', () => {
    const first = [{ month: '2026-12', yearly: false, auto: 590, manual: 0, trial: 0 }, { month: '2027-01', yearly: false, auto: 0, manual: 1490, trial: 590 }, { month: '2027-05', yearly: false, auto: 1, manual: 1, trial: 1 }];
    expect(cashForecast(first, '2026-12', 3)).toEqual([
      { month: '2026-12', auto: 590, manual: 0, trial: 0 },
      { month: '2027-01', auto: 590, manual: 1490, trial: 590 },
      { month: '2027-02', auto: 590, manual: 1490, trial: 590 },
    ]);
  });
  it('counts a yearly shop once a year', () => {
    const out = cashForecast([{ month: '2026-12', yearly: true, auto: 0, manual: 5900, trial: 0 }], '2026-12', 13);
    expect(out.map((m) => m.manual)).toEqual([5900, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5900]);
  });
  it('is all zeros with no shops', () => expect(cashForecast([], '2026-12', 1)).toEqual([{ month: '2026-12', auto: 0, manual: 0, trial: 0 }]));
});
