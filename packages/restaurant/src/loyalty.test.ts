import { describe, expect, it } from 'vitest';
import { baht } from './money';
import { formatThaiPhone, maxRedeemable, normalizeThaiPhone, pointsEarned, pointsValue, presetDiscount } from './loyalty';

const program = { bahtPerPoint: baht(25), pointValue: baht(1), minRedeem: 10 };

describe('presetDiscount', () => {
  it('takes a percent of the subtotal, rounded to the satang', () => {
    expect(presetDiscount(baht(200), { kind: 'percent', value: 10 })).toBe(baht(20));
    expect(presetDiscount(baht(99.99), { kind: 'percent', value: 15 })).toBe(1500); // 14.9985 → 15.00
  });
  it('caps a fixed amount at the subtotal', () => {
    expect(presetDiscount(baht(30), { kind: 'amount', value: baht(50) })).toBe(baht(30));
    expect(presetDiscount(0, { kind: 'amount', value: baht(50) })).toBe(0);
  });
});

describe('points', () => {
  it('earns whole points on the paid total', () => {
    expect(pointsEarned(baht(180), program)).toBe(7);
    expect(pointsEarned(baht(180), program, 1.5)).toBe(10);
    expect(pointsEarned(baht(500), program, 1.15)).toBe(23); // 22.999… in floating point
    expect(pointsEarned(baht(24.99), program)).toBe(0);
  });
  it('values redeemed points', () => {
    expect(pointsValue(20, program)).toBe(baht(20));
  });
  it('limits a redemption by balance, bill and minimum', () => {
    expect(maxRedeemable(30, baht(200), program)).toBe(30);
    expect(maxRedeemable(300, baht(45.5), program)).toBe(45);
    expect(maxRedeemable(9, baht(200), program)).toBe(0);
    expect(maxRedeemable(30, -100, program)).toBe(0);
  });
});

describe('Thai phones', () => {
  it('normalizes to the local form', () => {
    expect(normalizeThaiPhone('081-234-5678')).toBe('0812345678');
    expect(normalizeThaiPhone('+66 81 234 5678')).toBe('0812345678');
    expect(normalizeThaiPhone('02 123 4567')).toBe('021234567');
    expect(normalizeThaiPhone('12345')).toBeNull();
  });
  it('formats mobiles for display', () => {
    expect(formatThaiPhone('0812345678')).toBe('081-234-5678');
  });
});
