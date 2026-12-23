import { describe, expect, it } from 'vitest';
import { baht } from './money';
import { cashDifference, cashStatus, countToJson, countTotal, expectedCash, formatZReport } from './day-close';

describe('expectedCash', () => {
  it('adds float, cash sales and pay-ins and takes off pay-outs (parity with pgTAP 27)', () => {
    expect(expectedCash({ openingFloat: baht(500), cashSales: baht(100), payIns: baht(200), payOuts: baht(50) })).toBe(baht(750));
  });
  it('takes off cash refunds when there are any', () => {
    expect(expectedCash({ openingFloat: baht(500), cashSales: baht(100), cashRefunds: baht(30), payIns: 0, payOuts: 0 })).toBe(baht(570));
  });
  it('stays in whole satang', () => {
    expect(expectedCash({ openingFloat: baht(0.1), cashSales: baht(0.2), payIns: 0, payOuts: 0 })).toBe(30);
  });
});

describe('cashDifference', () => {
  it('is counted minus expected', () => {
    expect(cashDifference(baht(740), baht(750))).toBe(-1000);
    expect(cashDifference(baht(760.25), baht(750))).toBe(1025);
  });
  it('rounds stray fractions to the satang first', () => {
    expect(cashDifference(1000.5, 1000)).toBe(1);
  });
  it('labels short, over and exact', () => {
    expect(cashStatus(-1)).toBe('short');
    expect(cashStatus(1)).toBe('over');
    expect(cashStatus(0)).toBe('exact');
  });
});

describe('cash count by note', () => {
  const count = { notes: { 1000: 2, 500: 1, 100: 3, 20: 4 }, coins: baht(35.5) };
  it('adds notes and coins', () => {
    expect(countTotal(count)).toBe(baht(2000 + 500 + 300 + 80 + 35.5));
  });
  it('ignores negative and fractional note counts', () => {
    expect(countTotal({ notes: { 100: -2, 50: 1.7 }, coins: -5 })).toBe(baht(50));
  });
  it('stores only what was counted', () => {
    expect(countToJson(count)).toEqual({ 1000: 2, 500: 1, 100: 3, 20: 4, coins: 35.5 });
    expect(countToJson({ notes: {}, coins: 0 })).toEqual({});
  });
});

describe('formatZReport', () => {
  const z = {
    shopName: 'ร้านทดสอบ', branchName: 'สาขา 1', businessDate: '2026-12-22', closedAt: new Date('2026-12-22T15:00:00Z'),
    closedBy: 'ผู้จัดการ', byMethod: [{ label: 'เงินสด', amount: baht(100) }, { label: 'พร้อมเพย์', amount: baht(50) }],
    paymentsTotal: baht(150), billsCount: 1, discountsTotal: baht(20), voidsCount: 1, voidsTotal: baht(30),
    cash: { expected: baht(750), counted: baht(740), difference: baht(-10) },
  };
  it('lists methods, totals and the cash difference', () => {
    const text = formatZReport(z, 32);
    expect(text).toContain('สรุปปิดรอบ (Z)');
    expect(text).toContain('150.00');
    expect(text).toMatch(/ขาด\s+-10\.00/);
  });
  it('shows credit note refunds only when there were any', () => {
    expect(formatZReport(z)).not.toContain('ใบลดหนี้');
    expect(formatZReport({ ...z, creditNotes: { count: 2, total: baht(80) } }, 32)).toMatch(/ใบลดหนี้ 2 ใบ \(หักแล้ว\)\s+-80\.00/);
  });
  it('leaves out the cash part when no drawer was used', () => {
    expect(formatZReport({ ...z, cash: null })).not.toContain('นับได้');
  });
});
