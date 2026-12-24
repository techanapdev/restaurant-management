import { describe, expect, it } from 'vitest';
import { dishProfit, orderLineSheet, profitTotals, sortDishes, type DishSales, type OrderLine } from './dish-report';

const dish = (d: Partial<DishSales>): DishSales => ({ id: 'x', name: 'ก', category: null, qty: 2, sales: 200, unitCost: 30, recipe: true, ...d });

describe('dish profit', () => {
  it('is sales less the recipe for each one sold', () => {
    expect(dishProfit(dish({}))).toMatchObject({ sales: 20000, cost: 6000, profit: 14000, margin: 70 });
    expect(dishProfit(dish({ unitCost: 0.0355, qty: 100 })).cost).toBe(355);
    expect(dishProfit(dish({ sales: 40 }))).toMatchObject({ profit: -2000, margin: -50 });
  });
  it('stays unknown without a full cost, and out of the margin', () => {
    const list = [dish({}), dish({ name: 'ข', unitCost: null, sales: 1000 })].map(dishProfit);
    expect(list[1]).toMatchObject({ cost: null, profit: null, margin: null });
    expect(profitTotals(list)).toEqual({ sales: 120000, cost: 6000, profit: 14000, margin: 70, unknown: 1 });
    expect(profitTotals([])).toEqual({ sales: 0, cost: 0, profit: 0, margin: null, unknown: 0 });
  });
  it('gives a free dish no margin', () => expect(dishProfit(dish({ sales: 0 })).margin).toBeNull());
  it('sorts highest first, unknown last', () => {
    const list = [dish({ name: 'ก', unitCost: null, sales: 900 }), dish({ name: 'ข' }), dish({ name: 'ค', sales: 300, unitCost: 100 })].map(dishProfit);
    expect(sortDishes(list, 'profit').map((d) => d.name)).toEqual(['ข', 'ค', 'ก']);
    expect(sortDishes(list, 'sales').map((d) => d.name)).toEqual(['ก', 'ค', 'ข']);
  });
});

describe('order line sheet', () => {
  const line = (over: Partial<Record<number, unknown>>): OrderLine =>
    Object.assign(['2026-12-24', '12:00', 'AB12CD34', 'dine_in', 'T1', 'ข้าวผัด', 'ไข่ดาว', 3, 33.33, false, 'served', null, 'มิว', 'BILL1', null, null], over) as OrderLine;
  it('has a value for every heading', () => {
    const [head, row] = orderLineSheet([line({})], (k) => k);
    expect(row).toHaveLength(head!.length);
    expect(row).toEqual(['2026-12-24', '12:00', 'AB12CD34', 'ทานที่ร้าน', 'T1', 'ข้าวผัด', 'ไข่ดาว', 3, 33.33, 99.99, null, 'เสิร์ฟแล้ว', null, 'มิว', 'BILL1', null, null]);
  });
  it('charges nothing for cancelled and buffet dishes', () => {
    const rows = orderLineSheet([line({ 10: 'voided', 11: 'คีย์ผิด' }), line({ 9: true }), line({ 3: 'delivery', 14: 'grab', 15: 'GF-1' })], () => 'GrabFood');
    expect(rows[1]!.slice(9, 13)).toEqual([0, null, 'ยกเลิก', 'คีย์ผิด']);
    expect(rows[2]!.slice(9, 11)).toEqual([0, 'ใช่']);
    expect(rows[3]!.slice(15)).toEqual(['GrabFood', 'GF-1']);
  });
});
