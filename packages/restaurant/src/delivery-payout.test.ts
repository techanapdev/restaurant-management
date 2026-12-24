import { describe, expect, it } from 'vitest';
import {
  checkPayouts, checkSheet, columnsProblem, findTable, flowAccountSales, guessColumns, parseAmount, parseDay, payoutExpenses, payoutStores, payoutTotals, peakSales,
  readPayoutLines, rememberedColumns, type AppLine, type KeyedOrder,
} from './delivery-payout';

const line = (over: Partial<AppLine> = {}): AppLine => ({ app: 'grab', kind: 'order', ref: 'GF-101', date: '2026-12-10', gross: 10000, fee: 3210, net: 6790, label: null, ...over });
const bill = (over: Partial<KeyedOrder> = {}): KeyedOrder => ({ id: 'b1', app: 'grab', ref: 'GF-101', date: '2026-12-10', total: 10000, ...over });
const check = (lines: AppLine[], bills: KeyedOrder[], from = '2026-12-01', to = '2026-12-31') =>
  checkPayouts({ lines, bills, covered: [{ app: 'grab', from: '2026-12-05', to: '2026-12-15' }], from, to });

describe('guessing columns', () => {
  it('knows English headings', () => {
    expect(guessColumns(['Store', 'Created On', 'Transaction ID', 'Short Order ID', 'Status', 'Type', 'Net Sales', 'Commission', 'VAT on Commission', 'Net Total']))
      .toEqual({ store: 0, date: 1, ref: 3, status: 4, type: 5, gross: 6, fee: 7, feeVat: 8, net: 9 });
  });
  it('knows Thai headings', () => {
    expect(guessColumns(['วันที่สั่งซื้อ', 'เลขที่ออเดอร์', 'ยอดขายอาหาร', 'ค่าคอมมิชชั่น', 'ภาษีมูลค่าเพิ่มของค่าคอมมิชชั่น', 'ยอดสุทธิที่ร้านได้รับ', 'สถานะ']))
      .toEqual({ date: 0, ref: 1, gross: 2, fee: 3, feeVat: 4, net: 5, status: 6 });
  });
  it('does not take a transfer date for the order date, or a rate for the commission', () => {
    expect(guessColumns(['Transfer Date', 'Order Date', 'Commission Rate (%)', 'Commission'])).toEqual({ date: 1, fee: 3 });
  });
  it('finds the table below a title and past a summary sheet', () => {
    const at = findTable([{ rows: [['Total', '100']] }, { rows: [['Report'], [], ['Order ID', 'Date', 'Gross Sales', 'Net Payout']] }]);
    expect(at).toEqual({ sheet: 1, row: 2, columns: { ref: 0, date: 1, gross: 2, net: 3 } });
  });
  it('reuses the last choice only for the same headings', () => {
    expect(rememberedColumns(['x', 'y'], { ref: 'y', date: 'x' })).toEqual({ ref: 1, date: 0 });
    expect(rememberedColumns(['x'], { ref: 'y' })).toBeNull();
    expect(rememberedColumns(['x'], {})).toBeNull();
  });
  it('says what is missing', () => {
    expect(columnsProblem({ ref: 0, date: 1 })).toMatch('ยอดขายก่อนหัก');
    expect(columnsProblem({ ref: 0, date: 1, gross: 2 })).toMatch('GP');
    expect(columnsProblem({ ref: 0, date: 1, gross: 2, net: 2 })).toMatch('ซ้ำ');
    expect(columnsProblem({ ref: 0, date: 1, gross: 2, net: 3 })).toBeNull();
  });
});

describe('amounts and days', () => {
  it.each([['฿1,234.50', 123450], ['(12.00)', -1200], ['-12', -1200], ['', 0], ['-', 0], ['120.10000000000001', 12010], ['1e3', 100000], ['abc', null], ['(5', null], ['12-3', null]])('amount %s', (text, value) => {
    expect(parseAmount(text)).toBe(value);
  });
  it.each([
    ['2026-12-10', '2026-12-10'], ['10/12/2026 18:30', '2026-12-10'], ['10/12/2569', '2026-12-10'], ['10/12/69', '2026-12-10'], ['10/12/26', '2026-12-10'],
    ['20261210', '2026-12-10'], ['10 ธ.ค. 2569', '2026-12-10'], ['10 Dec 2026, 8:15 PM', '2026-12-10'], ['Dec 10, 2026', '2026-12-10'], ['10 มีนาคม 2569', '2026-03-10'],
    ['46366.75', '2026-12-10'], ['2026-12-09T20:00:00Z', '2026-12-10'], ['31/02/2026', null], ['hello', null], ['', null],
  ])('day %s', (text, day) => expect(parseDay(text)).toBe(day));
});

describe('reading lines', () => {
  const columns = { ref: 0, date: 1, gross: 2, fee: 3, feeVat: 4, net: 5, status: 6, type: 7 };
  const read = (...rows: string[][]) => readPayoutLines([['headings'], ...rows], 0, columns);

  it('takes a negative commission as commission', () => {
    expect(read(['#GF-1', '10/12/2026', '100', '-30', '-2.10', '67.90', 'Completed', 'GrabFood']).lines)
      .toEqual([{ kind: 'order', ref: 'GF-1', date: '2026-12-10', gross: 10000, fee: 3210, net: 6790, label: null }]);
  });
  it('adds up the rows of one order, and keeps two equal ads apart', () => {
    const { lines } = read(['1', '10/12/2026', '100', '30', '2.1', '67.9', '', ''], ['1', '10/12/2026', '50', '15', '1.05', '33.95', '', ''],
      ['', '10/12/2026', '0', '0', '0', '-20', '', 'Ads'], ['', '10/12/2026', '0', '0', '0', '-20', '', 'Ads']);
    expect(lines.map((l) => [l.kind, l.gross, l.net])).toEqual([['order', 15000, 10185], ['other', 0, -2000], ['other', 0, -2000]]);
  });
  it('sees cancelled orders', () => expect(read(['1', '10/12/2026', '100', '0', '0', '0', 'ยกเลิกโดยลูกค้า', '']).lines[0]!.kind).toBe('cancelled'));
  it('lists rows it cannot read, but not blank or total rows', () => {
    const r = read(['1', 'soon', '1', '', '', '', '', ''], ['2', '10/12/2026', 'x', '', '', '', '', ''], ['', '', '', '', '', '', '', ''], ['Total', '', '9', '', '', '', '', '']);
    expect(r.lines).toEqual([]);
    expect(r.skipped).toEqual([{ row: 2, reason: 'อ่านวันที่ไม่ได้' }, { row: 3, reason: 'อ่านจำนวนเงินไม่ได้' }]);
  });
  it('reads month-first dates when the file shows it', () => {
    const r = read(['1', '12/09/2026', '1', '0', '0', '1', '', ''], ['2', '12/13/2026', '1', '0', '0', '1', '', '']);
    expect([r.from, r.to]).toEqual(['2026-12-09', '2026-12-13']);
  });
  it('takes one branch out of a report of several', () => {
    const rows = [['h'], ['1', '2026-12-10', '100', '68', 'สยาม'], ['2', '2026-12-10', '50', '34', 'อารีย์'], ['3', '2026-12-10', '10', '6', 'สยาม']];
    const c = { ref: 0, date: 1, gross: 2, net: 3, store: 4 };
    expect(payoutStores(rows, 0, c)).toEqual(['สยาม', 'อารีย์']);
    expect(readPayoutLines(rows, 0, c, 'สยาม').lines.map((l) => l.ref)).toEqual(['1', '3']);
  });
  it('works out commission from the payout when there is no such column', () => {
    const r = readPayoutLines([['h'], ['1', '2026-12-10', '100', '68']], 0, { ref: 0, date: 1, gross: 2, net: 3 });
    expect(r.lines[0]).toMatchObject({ fee: 3200, net: 6800 });
  });
});

describe('checking against the till', () => {
  it('pairs the same number however it was typed', () => expect(check([line()], [bill({ ref: 'gf 101' })])).toMatchObject([{ status: 'ok', guessed: false }]));
  it('allows a baht, not two', () => {
    expect(check([line()], [bill({ total: 10100 })])[0]!.status).toBe('ok');
    expect(check([line()], [bill({ total: 10200 })])[0]!.status).toBe('amount');
  });
  it('pairs the last digits when only one order fits', () => {
    expect(check([line({ ref: 'A-998877' })], [bill({ ref: '877' })])).toMatchObject([{ status: 'ok', guessed: false }]);
    expect(check([line({ ref: 'A-1877' }), line({ ref: 'A-2877' })], [bill({ ref: '877' })]).map((r) => r.status).sort()).toEqual(['no_bill', 'no_bill', 'not_paid']);
  });
  it('pairs by day and amount as a guess, only when nothing else fits', () => {
    expect(check([line()], [bill({ ref: null })])).toMatchObject([{ status: 'ok', guessed: true }]);
    expect(check([line()], [bill({ ref: null }), bill({ id: 'b2', ref: null })])).toHaveLength(3);
  });
  it('pairs an order that crossed midnight, and one number used again on another day', () => {
    expect(check([line()], [bill({ date: '2026-12-11' })])[0]!.status).toBe('ok');
    const rows = check([line(), line({ date: '2026-12-11', gross: 20000 })], [bill(), bill({ id: 'b2', date: '2026-12-11', total: 20000 })]);
    expect(rows.map((r) => r.status)).toEqual(['ok', 'ok']);
  });
  it('finds money taken for a cancelled order, and stays quiet about other cancelled ones', () => {
    expect(check([line({ kind: 'cancelled' })], [bill()])[0]!.status).toBe('cancelled');
    expect(check([line({ kind: 'cancelled' })], [])).toEqual([]);
  });
  it('misses a bill only on days a report covers, for the same app', () => {
    expect(check([], [bill()])[0]!.status).toBe('not_paid');
    expect(check([], [bill({ date: '2026-12-20' })])).toEqual([]);
    expect(check([], [bill({ app: 'lineman' })])).toEqual([]);
  });
  it('uses days around the period to pair, without showing them', () => {
    expect(check([line({ date: '2026-12-09' })], [bill()], '2026-12-10')).toEqual([]);
  });
  it('stays quick with a month of a very busy shop where nothing matches', () => {
    const day = (n: number) => `2026-12-${String((n % 30) + 1).padStart(2, '0')}`;
    const lines = Array.from({ length: 5000 }, (_, n) => line({ ref: `A${n}X`, date: day(n), gross: 10000 + n * 300 }));
    const bills = Array.from({ length: 5000 }, (_, n) => bill({ id: `${n}`, ref: `B${n}Y`, date: day(n), total: 9000000 + n * 300 }));
    const started = performance.now();
    expect(check(lines, bills).length).toBeGreaterThan(5000);
    expect(performance.now() - started).toBeLessThan(3000);
  });
  it('puts missing money first', () => {
    expect(check([line({ ref: 'X-555', gross: 7000 }), line()], [bill(), bill({ id: 'b2', ref: 'GF-900', total: 5000 })]).map((r) => r.status)).toEqual(['not_paid', 'no_bill', 'ok']);
  });
});

describe('totals and files', () => {
  const lines = [line({ net: 6290 }), line({ ref: 'GF-102', gross: 20000, fee: 6420, net: 13580 }), line({ kind: 'other', ref: null, gross: 0, fee: 0, net: -1000, label: 'Ads' })];

  it('accounts for every satang between sales and payout', () => {
    const [t] = payoutTotals(lines, { grab: 30 });
    expect(t).toMatchObject({ orders: 2, gross: 30000, fee: 9630, deducted: 500, other: -1000, net: 18870, rate: 32.1, agreed: 32.1, overcharged: false });
    expect(t!.gross - t!.fee - t!.deducted + t!.other).toBe(t!.net);
    expect(payoutTotals(lines, { grab: 25 })[0]!.overcharged).toBe(true);
    expect(payoutTotals(lines, {})[0]).toMatchObject({ agreed: null, overcharged: false });
  });
  it('writes a sale per app per day', () => {
    expect(flowAccountSales(lines).slice(1)).toEqual([['2026-12-10', 'ขายอาหารผ่าน GrabFood', 1, 'วัน', 300, 0, 'GrabFood', '2 ออร์เดอร์']]);
    expect(peakSales(lines, false)[1]).toContain('ไม่มีภาษี');
  });
  it('writes what the app kept, leaving out what is zero', () => {
    expect(payoutExpenses(lines).slice(1).map((r) => r[4])).toEqual([96.3, 5, 10]);
    expect(payoutExpenses([line()])).toHaveLength(2);
  });
  it('writes the difference of each order', () => {
    expect(checkSheet(check([line({ gross: 9000 })], [bill()]))[1]).toEqual(['ยอดไม่ตรง', 'GrabFood', '2026-12-10', 'GF-101', 'GF-101', 90, 100, -10, 32.1, 67.9, 'เลขออร์เดอร์']);
  });
});
