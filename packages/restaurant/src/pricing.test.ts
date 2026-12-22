import { describe, expect, it } from 'vitest';
import { hasChannelPrices, priceFor } from './pricing';

describe('priceFor', () => {
  const p = { dineIn: 5000, takeaway: 5500, delivery: 6500 };
  it('uses each channel price', () => {
    expect(priceFor(p, 'dine_in')).toBe(5000);
    expect(priceFor(p, 'takeaway')).toBe(5500);
    expect(priceFor(p, 'delivery')).toBe(6500);
  });
  it('QR and LINE pay the base price', () => {
    expect(priceFor(p, 'qr')).toBe(5000);
    expect(priceFor(p, 'line')).toBe(5000);
  });
  it('falls back to the base price when none is set', () => {
    expect(priceFor({ dineIn: 1000 }, 'delivery')).toBe(1000);
    expect(priceFor({ dineIn: 1000, takeaway: null }, 'takeaway')).toBe(1000);
  });
  it('a price of zero is a real price, not "unset"', () => {
    expect(priceFor({ dineIn: 1000, takeaway: 0 }, 'takeaway')).toBe(0);
  });
});

describe('hasChannelPrices', () => {
  it('only when a channel differs from dine-in', () => {
    expect(hasChannelPrices({ dineIn: 1000, takeaway: 1000, delivery: null })).toBe(false);
    expect(hasChannelPrices({ dineIn: 1000, delivery: 1200 })).toBe(true);
  });
});
