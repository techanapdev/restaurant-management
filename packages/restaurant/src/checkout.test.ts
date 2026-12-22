import { describe, expect, it } from 'vitest';
import { computeBill } from './billing';
import { cashSuggestions, changeDue, formatReceipt } from './checkout';
import { displayWidth } from './ticket';

describe('cash helpers', () => {
  it('suggests the exact amount and the next round notes', () => {
    expect(cashSuggestions(27500)).toEqual([27500, 28000, 30000, 50000]);
    expect(cashSuggestions(10000)).toEqual([10000, 50000, 100000]);
    expect(cashSuggestions(0)).toEqual([]);
  });
  it('never gives negative change', () => {
    expect(changeDue(30000, 27500)).toBe(2500);
    expect(changeDue(20000, 27500)).toBe(0);
  });
});

describe('computeBill parity with the database (05_checkout.test.sql)', () => {
  it('inclusive VAT with 10% service charge', () => {
    expect(computeBill([{ qty: 1, unitPrice: 25000 }], { vatMode: 'inclusive', vatRate: 0.07, serviceChargeRate: 0.1 }))
      .toEqual({ subtotal: 25000, discount: 0, serviceCharge: 2500, vat: 1799, total: 27500 });
  });
  it('exclusive VAT is added on top', () => {
    expect(computeBill([{ qty: 1, unitPrice: 10000 }], { vatMode: 'exclusive', vatRate: 0.07, serviceChargeRate: 0.1 }))
      .toMatchObject({ serviceCharge: 1000, vat: 770, total: 11770 });
  });
  it('discount before service charge and VAT', () => {
    expect(computeBill([{ qty: 1, unitPrice: 15000 }], { vatMode: 'inclusive', vatRate: 0.07, serviceChargeRate: 0.1 }, 5000))
      .toMatchObject({ serviceCharge: 1000, vat: 720, total: 11000 });
  });
});

describe('formatReceipt', () => {
  const text = formatReceipt({
    shopName: 'ครัวบ้านสวน', branchName: 'สาขาสยาม', where: 'โต๊ะ T1', billRef: 'AB12', at: new Date('2026-12-22T12:00:00Z'),
    lines: [{ description: 'ข้าวกะเพราหมูกรอบ', qty: 2, amount: 15000 }, { description: 'ชาไทยเย็น', qty: 0.5, amount: 2250 }],
    subtotal: 17250, discount: 0, serviceCharge: 0, vat: 1129, vatMode: 'inclusive', total: 17250,
    payments: [{ method: 'เงินสด', amount: 17250 }], change: 2750,
  });
  it('fits the paper width', () => {
    for (const line of text.split('\n')) expect(displayWidth(line)).toBeLessThanOrEqual(32);
  });
  it('shows shared quantities, totals, VAT and change', () => {
    expect(text).toContain('0.5 ชาไทยเย็น');
    expect(text).toMatch(/ยอดสุทธิ\s+172\.50/);
    expect(text).toMatch(/\(รวม VAT แล้ว\s+11\.29\)/);
    expect(text).toMatch(/เงินทอน\s+27\.50/);
  });
});
