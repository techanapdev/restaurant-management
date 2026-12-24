import { describe, expect, it } from 'vitest';
import { baht } from './money';
import { forecastDay, formatPrepList, ingredientNeeds, pastError, portions, type DishHistory, type HistoryDay } from './forecast';
import { addDaysTo } from './shifts';

// 2026-12-24 is a Thursday.
const TODAY = '2026-12-24';
const day = (d: string, sales: number, bills = 10): HistoryDay => ({ day: d, sales, bills });
const dish = (days: Record<string, number>, id = 'a'): DishHistory => ({ id, name: `เมนู ${id}`, category: null, days });

describe('forecastDay', () => {
  const fridays = [day('2026-12-18', 1000), day('2026-12-11', 500), day('2026-12-04', 500), day('2026-11-27', 500), day('2026-11-20', 9999)];

  it('uses the same weekday of the last four weeks, the latest most', () => {
    const f = forecastDay({ days: [...fridays, day('2026-12-23', 7777)], dishes: [dish({ '2026-12-18': 10, '2026-11-27': 5 })] }, '2026-12-25', TODAY)!;
    expect(f.basis).toBe('weekday');
    expect(f.from).toEqual(['2026-12-18', '2026-12-11', '2026-12-04', '2026-11-27']);
    expect(f.sales).toBe(baht(700)); // (4·1000 + 3·500 + 2·500 + 1·500) / 10
    expect(f.dishes[0]).toMatchObject({ expected: 4.5, most: 10 });
  });
  it('skips days the shop was closed', () => {
    const f = forecastDay({ days: [day('2026-12-18', 0, 0), ...fridays.slice(1)], dishes: [] }, '2026-12-25', TODAY)!;
    expect(f.from[0]).toBe('2026-12-11');
  });
  it('falls back to the latest open days, and to nothing with too few', () => {
    const week = [day('2026-12-23', 300), day('2026-12-22', 300), day('2026-12-21', 600)];
    expect(forecastDay({ days: week, dishes: [] }, '2026-12-25', TODAY)).toMatchObject({ basis: 'recent', sales: baht(400) });
    expect(forecastDay({ days: week.slice(1), dishes: [] }, '2026-12-25', TODAY)).toBeNull();
  });
  it('does not count today, or the weeks before a new dish', () => {
    const f = forecastDay({ days: [...fridays, day(TODAY, 5)], dishes: [dish({ '2026-12-11': 6, '2026-12-18': 6 }), dish({ [TODAY]: 3 }, 'b')] }, '2026-12-25', TODAY)!;
    expect(f.dishes).toEqual([expect.objectContaining({ id: 'a', expected: 6 })]);
  });
});

describe('portions and ingredients', () => {
  it('rounds up, without floating-point extras', () => {
    expect([portions(4.2), portions(10, 10), portions(3, -100), portions(0.1)]).toEqual([5, 11, 0, 1]);
  });
  it('adds up recipes and puts what is short first', () => {
    const dishes = [{ id: 'a', name: 'a', category: null, expected: 9.5, most: 12 }, { id: 'b', name: 'b', category: null, expected: 2, most: 2 }];
    const needs = ingredientNeeds([
      { id: 'egg', name: 'ก ไข่', unit: 'ฟอง', onHand: 100, perDish: { a: 1, b: 2 } },
      { id: 'pork', name: 'หมู', unit: 'กรัม', onHand: 1000, perDish: { a: 120 } },
      { id: 'oil', name: 'น้ำมัน', unit: 'มล.', onHand: null, perDish: { a: 10 } },
      { id: 'x', name: 'ไม่ใช้', unit: 'กก.', onHand: 0, perDish: {} },
    ], dishes);
    expect(needs.map((n) => [n.id, n.need, n.short])).toEqual([['pork', 1200, 200], ['egg', 14, 0], ['oil', 100, null]]);
  });
  it('treats a count below zero as empty', () => {
    const [need] = ingredientNeeds([{ id: 'e', name: 'e', unit: 'u', onHand: -5, perDish: { a: 1 } }], [{ id: 'a', name: 'a', category: null, expected: 3, most: 3 }]);
    expect(need!.short).toBe(3);
  });
});

describe('pastError', () => {
  it('checks each past day against only what came before it', () => {
    const steady = Array.from({ length: 28 }, (_, i) => day(addDaysTo(TODAY, -1 - i), 1000));
    expect(pastError({ days: steady }, TODAY)).toEqual({ percent: 0, days: 14 });
    expect(pastError({ days: steady.map((d) => (d.day === '2026-12-23' ? { ...d, sales: 2000 } : d)) }, TODAY)!.percent).toBe(7);
    expect(pastError({ days: steady.slice(0, 6) }, TODAY)).toBeNull();
  });
});

it('prints a list that fits the paper', () => {
  const text = formatPrepList('ศ. 25 ธ.ค.', [{ name: 'เมนู', lines: [{ name: 'ผัดกะเพรา', amount: '12 จาน' }, { name: 'ข้าวผัดปูก้อนพิเศษใส่ไข่ดาวเพิ่มข้าวหอมมะลิ', amount: '3 จาน' }] }], 32);
  expect(text).toContain('[ ] ผัดกะเพรา');
  expect(text.split('\n')).toHaveLength(8);
});
