import { describe, expect, it } from 'vitest';
import { applyPriceRule, type PriceRule } from './bulk-price';
import { baht } from './money';

const dish = { dineIn: baht(95), takeaway: null, delivery: baht(110) };
const rule = (r: Partial<PriceRule>): PriceRule => ({ target: 'all', how: 'percent', value: 10, roundTo: 0, ...r });

describe('applyPriceRule', () => {
  it('raises every price the dish has', () => {
    expect(applyPriceRule(dish, rule({}))).toEqual({ dineIn: baht(104.5), takeaway: null, delivery: baht(121) });
  });
  it('rounds to the nearest 5 baht', () => {
    expect(applyPriceRule(dish, rule({ roundTo: 5 }))).toEqual({ dineIn: baht(105), takeaway: null, delivery: baht(120) });
  });
  it('changes one channel, starting from the dine-in price when it has none', () => {
    expect(applyPriceRule(dish, rule({ target: 'takeaway', how: 'amount', value: baht(10) }))).toEqual({ ...dish, takeaway: baht(105) });
    expect(applyPriceRule(dish, rule({ target: 'dineIn', how: 'amount', value: baht(5) }))).toEqual({ ...dish, dineIn: baht(100) });
  });
  it('never goes below zero, and sets one price exactly', () => {
    expect(applyPriceRule(dish, rule({ target: 'dineIn', how: 'amount', value: baht(-100) })).dineIn).toBe(0);
    expect(applyPriceRule(dish, rule({ target: 'dineIn', how: 'set', value: baht(99), roundTo: 10 })).dineIn).toBe(baht(99));
  });
});
