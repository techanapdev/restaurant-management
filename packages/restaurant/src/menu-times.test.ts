import { describe, expect, it } from 'vitest';
import { daysText, onSaleAt, saleTimeText, timesOfDish, type SaleTime } from './menu-times';

const TZ = 'Asia/Bangkok';
const at = (local: string) => new Date(`${local}:00+07:00`);
// The same cases as 68_menu_times.test.sql. 21 Dec 2026 is a Monday.
const sold = (days: number[], start: string, end: string, local: string) => onSaleAt([{ days, start, end }], at(local), TZ);

describe('onSaleAt', () => {
  it('is always on without times', () => expect(onSaleAt(null, new Date(), TZ)).toBe(true));
  it('runs from the start up to the end', () => {
    expect(sold([1], '06:00', '11:00', '2026-12-21T06:00')).toBe(true);
    expect(sold([1], '06:00', '11:00', '2026-12-21T05:59')).toBe(false);
    expect(sold([1], '06:00', '11:00', '2026-12-21T11:00')).toBe(false);
    expect(sold([1], '06:00', '11:00', '2026-12-22T07:00')).toBe(false);
  });
  it('past midnight belongs to the day it started', () => {
    expect(sold([1], '22:00', '02:00', '2026-12-21T23:30')).toBe(true);
    expect(sold([1], '22:00', '02:00', '2026-12-22T01:30')).toBe(true);
    expect(sold([1], '22:00', '02:00', '2026-12-21T01:30')).toBe(false);
    expect(sold([7], '22:00', '02:00', '2026-12-21T01:30')).toBe(true);
  });
  it('covers the whole day when start and end are the same', () => {
    expect(sold([1], '00:00', '00:00', '2026-12-21T15:00')).toBe(true);
    expect(sold([1], '00:00', '00:00', '2026-12-22T00:00')).toBe(false);
  });
});

describe('words', () => {
  const t = (days: number[], start: string, end: string): SaleTime => ({ days, start, end });
  it('days', () => {
    expect(daysText([1, 2, 3, 4, 5, 6, 7])).toBe('ทุกวัน');
    expect(daysText([5, 1, 2, 3, 4])).toBe('จ.–ศ.');
    expect(daysText([7, 6])).toBe('ส. อา.');
    expect(daysText([1, 3, 5])).toBe('จ. พ. ศ.');
  });
  it('times', () => {
    expect(saleTimeText(t([1, 2, 3, 4, 5, 6, 7], '06:00', '11:00'))).toBe('06:00–11:00');
    expect(saleTimeText(t([1, 2, 3, 4, 5], '11:00', '14:00'))).toBe('จ.–ศ. 11:00–14:00');
    expect(saleTimeText(t([6, 7], '00:00', '00:00'))).toBe('ส. อา. ทั้งวัน');
  });
});

it('a dish uses its own times before its category’s', () => {
  const breakfast = { days: [1], start: '06:00', end: '11:00', categoryIds: ['c1'], itemIds: [] };
  const always = { days: [1], start: '00:00', end: '00:00', categoryIds: [], itemIds: ['d2'] };
  const times = [breakfast, always];
  expect(timesOfDish({ id: 'd1', categoryId: 'c1' }, times)).toEqual([breakfast]);
  expect(timesOfDish({ id: 'd2', categoryId: 'c1' }, times)).toEqual([always]);
  expect(timesOfDish({ id: 'd3', categoryId: null }, times)).toBeNull();
});
