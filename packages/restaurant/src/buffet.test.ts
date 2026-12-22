import { describe, expect, it } from 'vitest';
import { buffetCharges, roundAllowance, type BuffetPackage } from './buffet';
import { baht } from './money';

const pkg: BuffetPackage = {
  id: 'p',
  name: 'ชาบู 399',
  priceAdult: baht(399),
  priceChild: baht(199),
  durationMinutes: 90,
  includedItemIds: new Set(['pork']),
  rules: { overtimeFeePer15Min: baht(30), graceMinutes: 5, maxItemsPerRound: 10, roundMinutes: 30 },
};
const t0 = new Date('2026-12-22T12:00:00+07:00');
const at = (min: number) => new Date(t0.getTime() + min * 60_000);

describe('buffetCharges', () => {
  it('charges per head by age group', () => {
    expect(buffetCharges(pkg, { adult: 2, child: 1 }, t0, at(80))).toEqual([
      { description: 'ชาบู 399 (ผู้ใหญ่)', qty: 2, unitPrice: 39900 },
      { description: 'ชาบู 399 (เด็ก)', qty: 1, unitPrice: 19900 },
    ]);
  });
  it('adds overtime per started 15 minutes after grace', () => {
    const lines = buffetCharges(pkg, { adult: 2, child: 0 }, t0, at(90 + 5 + 16));
    expect(lines.at(-1)).toEqual({ description: 'เกินเวลา 30 นาที', qty: 2, unitPrice: 6000 });
  });
  it('no overtime inside grace', () => {
    expect(buffetCharges(pkg, { adult: 2, child: 0 }, t0, at(94))).toHaveLength(1);
  });
});

describe('roundAllowance', () => {
  it('counts only items ordered in the current round', () => {
    const r = roundAllowance(pkg, t0, at(40), [at(5), at(31), at(35)]);
    expect(r).toEqual({ remaining: 8, roundEndsAt: at(60) });
  });
});
