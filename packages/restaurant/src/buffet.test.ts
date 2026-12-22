import { describe, expect, it } from 'vitest';
import { buffetCharges, buffetHeadPrices, isWeekend, leftoverCharge, roundAllowance, type BuffetPackage } from './buffet';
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
    const r = roundAllowance(pkg, t0, at(40), [{ at: at(5), qty: 4 }, { at: at(31), qty: 1 }, { at: at(35), qty: 3 }]);
    expect(r).toEqual({ remaining: 6, roundEndsAt: at(60) });
  });
});

describe('buffetHeadPrices', () => {
  const p = { priceAdult: baht(299), priceChild: baht(199), weekendPriceAdult: baht(349) };
  it('weekday: branch override wins, child falls back to the brand', () => {
    expect(buffetHeadPrices(p, { priceAdult: baht(279) }, false)).toEqual({ adult: baht(279), child: baht(199) });
  });
  it('weekend: brand weekend price unless the branch has its own', () => {
    expect(buffetHeadPrices(p, { priceAdult: baht(279) }, true)).toEqual({ adult: baht(349), child: baht(199) });
    expect(buffetHeadPrices(p, { weekendPriceAdult: baht(399) }, true).adult).toBe(baht(399));
  });
  it('no weekend price: the weekday price; no child price: the adult price', () => {
    expect(buffetHeadPrices({ priceAdult: baht(100) }, null, true)).toEqual({ adult: baht(100), child: baht(100) });
  });
});

describe('isWeekend', () => {
  it('uses the branch time zone', () => {
    // 2026-12-25 17:30Z is Saturday 00:30 in Bangkok; an hour earlier is still Friday.
    expect(isWeekend(new Date('2026-12-25T17:30:00Z'))).toBe(true);
    expect(isWeekend(new Date('2026-12-25T16:30:00Z'))).toBe(false);
  });
});

describe('leftoverCharge', () => {
  it('charges every started 100 g', () => {
    expect(leftoverCharge({ leftoverFeePer100g: baht(50) }, 250)).toEqual({
      description: 'อาหารเหลือ 250 กรัม (ต่อ 100 กรัม)', qty: 3, unitPrice: baht(50),
    });
  });
  it('nothing without a rate or a weight', () => {
    expect(leftoverCharge({}, 300)).toBeNull();
    expect(leftoverCharge({ leftoverFeePer100g: baht(50) }, 0)).toBeNull();
  });
});
