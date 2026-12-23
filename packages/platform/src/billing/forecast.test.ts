import { describe, expect, it } from 'vitest';
import { cashForecast } from './forecast';

describe('cashForecast', () => {
  it('counts a shop from its first due month on, over the new year', () => {
    const first = [{ month: '2026-12', auto: 590, manual: 0, trial: 0 }, { month: '2027-01', auto: 0, manual: 1490, trial: 590 }, { month: '2027-05', auto: 1, manual: 1, trial: 1 }];
    expect(cashForecast(first, '2026-12', 3)).toEqual([
      { month: '2026-12', auto: 590, manual: 0, trial: 0 },
      { month: '2027-01', auto: 590, manual: 1490, trial: 590 },
      { month: '2027-02', auto: 590, manual: 1490, trial: 590 },
    ]);
  });
  it('is all zeros with no shops', () => expect(cashForecast([], '2026-12', 1)).toEqual([{ month: '2026-12', auto: 0, manual: 0, trial: 0 }]));
});
