import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { accountingDays, accountingTotals, billSheet, dailySheet, type AccountingRow } from './accounting';
import { cartReducer, cartToSyncOrder, emptyCart } from './cart';
import { DELIVERY_APPS, deliveryLabel, deliveryRates } from './delivery-apps';
import { byUrgency, daysLeft, foodCostPercent, recipeCost, stockLevel, stockValue } from './stock';

describe('delivery apps', () => {
  it('are named as in the database', () => {
    const dir = join(__dirname, '../../../supabase/migrations');
    const sql = readdirSync(dir).sort().map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
    const last = [...sql.matchAll(/function app\.delivery_app_name\([\s\S]*?case p_app([\s\S]*?)end \$\$/gi)].at(-1)![1]!;
    expect([...last.matchAll(/when '(\w+)' then '([^']+)'/g)].map((m) => ({ key: m[1], name: m[2] }))).toEqual([...DELIVERY_APPS]);
  });
  it('read a branch’s rates and ignore the rest', () => {
    expect(deliveryRates({ deliveryApps: { grab: 30, lineman: 0, uber: 5, shopee: '30', other: 130 } })).toEqual({ grab: 30, lineman: 0 });
    expect(deliveryRates(null)).toEqual({});
  });
  it('travel with a delivery order only', () => {
    let cart = cartReducer(emptyCart('delivery'), { type: 'add', item: { menuItemId: 'm', name: 'ข้าว', price: 100, stationKey: null } });
    cart = cartReducer(cart, { type: 'setDelivery', delivery: { app: 'grab', ref: ' GF-1 ' } });
    const ctx = { tenantId: 't', branchId: 'b', deviceId: 'd' };
    expect(cartToSyncOrder(cart, ctx).order).toMatchObject({ delivery_app: 'grab', delivery_ref: 'GF-1' });
    expect(deliveryLabel(cart.delivery!)).toBe('GrabFood GF-1');
    const takeaway = cartReducer(cart, { type: 'setChannel', channel: 'takeaway' });
    expect(cartToSyncOrder(takeaway, ctx).order).not.toHaveProperty('delivery_app');
    expect(cartReducer(cart, { type: 'clear' }).delivery).toBeUndefined(); // the next order is another one
  });
});

describe('stock', () => {
  it('tells what to buy', () => {
    expect(stockLevel({ onHand: null, lowAt: null })).toBe('untracked');
    expect(stockLevel({ onHand: -1, lowAt: null })).toBe('out');
    expect(stockLevel({ onHand: 5, lowAt: 5 })).toBe('low');
    expect(stockLevel({ onHand: 5, lowAt: null })).toBe('ok');
    const item = (name: string, onHand: number | null, lowAt: number | null = null) => ({ name, onHand, lowAt, used7: 0 });
    expect(byUrgency([item('ก', 9), item('ข', null), item('ค', 1, 2), item('ง', 0)]).map((i) => i.name)).toEqual(['ง', 'ค', 'ก', 'ข']);
  });
  it('estimates how long it lasts', () => {
    expect(daysLeft({ onHand: 10, used7: 14 })).toBe(5);
    expect(daysLeft({ onHand: -3, used7: 14 })).toBe(0);
    expect(daysLeft({ onHand: 10, used7: 0 })).toBeNull();
  });
  it('costs a dish only when every price is known', () => {
    expect(recipeCost([{ qty: 1, unitCost: 4.5 }, { qty: 150, unitCost: 0.0355 }])).toBe(983);
    expect(recipeCost([{ qty: 1, unitCost: 4.5 }, { qty: 1, unitCost: null }])).toBeNull();
    expect(recipeCost([])).toBeNull();
    expect(foodCostPercent(983, 5000)).toBe(20);
    expect(foodCostPercent(983, 0)).toBeNull();
    expect(stockValue([{ onHand: 10, unitCost: 4.5 }, { onHand: -5, unitCost: 4 }, { onHand: 3, unitCost: null }])).toBe(4500);
  });
});

describe('accounting', () => {
  const row = (r: Partial<AccountingRow>): AccountingRow => ({
    kind: 'bill', date: '2026-12-01', time: '12:00', ref: 'A', taxNumber: null, buyer: null, buyerTaxId: null,
    discount: 0, service: 0, vat: 7, total: 107, paid: { cash: 107 }, ...r,
  });
  const rows = [row({}), row({ date: '2026-12-02', vat: 0.07, total: 1.1, paid: { promptpay: 1, cash: 0.1 } }),
    row({ kind: 'credit_note', vat: -7, total: -107, paid: { cash: -107 } })];
  it('adds up in satang, credit notes taken off', () => {
    expect(accountingTotals(rows)).toMatchObject({ bills: 2, creditNotes: 1, vat: 7, total: 110, net: 103, paid: { cash: 10, promptpay: 100 } });
    expect(accountingDays(rows).map((d) => [d.date, d.total])).toEqual([['2026-12-01', 0], ['2026-12-02', 110]]);
  });
  it('has a cell for every heading', () => {
    for (const sheet of [dailySheet(rows), billSheet(rows)]) expect(new Set(sheet.map((r) => r.length)).size).toBe(1);
    expect(billSheet(rows)).toHaveLength(4);
  });
});
