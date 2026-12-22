import { describe, expect, it } from 'vitest';
import { computeBill } from './billing';
import { baht } from './money';

const lines = [
  { qty: 2, unitPrice: baht(80) },
  { qty: 1, unitPrice: baht(45) },
];

describe('computeBill', () => {
  it('extracts VAT from inclusive prices', () => {
    const t = computeBill(lines, { vatMode: 'inclusive', vatRate: 0.07, serviceChargeRate: 0 });
    expect(t).toEqual({ subtotal: 20500, discount: 0, serviceCharge: 0, vat: 1341, total: 20500 });
  });

  it('adds service charge then VAT for exclusive pricing', () => {
    const t = computeBill(lines, { vatMode: 'exclusive', vatRate: 0.07, serviceChargeRate: 0.1 }, baht(5));
    // net 200, SC 20, VAT 7% of 220 = 15.40, total 235.40
    expect(t).toEqual({ subtotal: 20500, discount: 500, serviceCharge: 2000, vat: 1540, total: 23540 });
  });

  it('handles shops without VAT', () => {
    expect(computeBill(lines, { vatMode: 'none', vatRate: 0, serviceChargeRate: 0 }).total).toBe(20500);
  });

  it('rejects a discount larger than the subtotal', () => {
    expect(() => computeBill(lines, { vatMode: 'none', vatRate: 0, serviceChargeRate: 0 }, baht(500))).toThrow();
  });
});
