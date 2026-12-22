import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY } from './billing';
import { MAX_QR_LINE_QTY, lineLabel, cartCount, cartReducer, cartToQrItems, cartToSyncOrder, cartTotals, emptyCart, type MenuEntry } from './cart';
import { baht } from './money';

let n = 0;
const id = () => `id-${++n}`;
const padThai: MenuEntry = { menuItemId: 'm1', name: 'ผัดไทย', price: baht(89), stationKey: 'hot' };
const tea: MenuEntry = { menuItemId: 'm2', name: 'ชาเย็น', price: baht(45), stationKey: 'bar' };

describe('cartReducer', () => {
  it('stacks the same item and computes totals', () => {
    let c = emptyCart();
    c = cartReducer(c, { type: 'add', item: padThai }, id);
    c = cartReducer(c, { type: 'add', item: padThai }, id);
    c = cartReducer(c, { type: 'add', item: tea }, id);
    expect(c.lines).toHaveLength(2);
    expect(cartCount(c)).toBe(3);
    expect(cartTotals(c, DEFAULT_POLICY).total).toBe(baht(223));
  });

  it('a line with a note does not absorb new adds', () => {
    let c = cartReducer(emptyCart(), { type: 'add', item: padThai }, id);
    c = cartReducer(c, { type: 'setNote', lineId: c.lines[0]!.id, note: 'ไม่ใส่ถั่ว' }, id);
    c = cartReducer(c, { type: 'add', item: padThai }, id);
    expect(c.lines.map((l) => [l.qty, l.note])).toEqual([[1, 'ไม่ใส่ถั่ว'], [1, '']]);
  });

  it('qty 0 removes, qty is clamped', () => {
    let c = cartReducer(emptyCart(), { type: 'add', item: tea }, id);
    const lineId = c.lines[0]!.id;
    expect(cartReducer(c, { type: 'setQty', lineId, qty: 500 }, id).lines[0]!.qty).toBe(99);
    c = cartReducer(c, { type: 'setQty', lineId, qty: 0 }, id);
    expect(c.lines).toEqual([]);
  });
});

describe('modifiers on cart lines', () => {
  const tea2 = (optionId: string, name: string, price = 0): MenuEntry => ({
    ...tea, modifiers: [{ groupId: 'g', optionId, name, price: baht(price) }],
  });
  it('stacks only identical choices and prices the add-ons', () => {
    let c = cartReducer(emptyCart(), { type: 'add', item: tea2('a', 'หวานน้อย') }, id);
    c = cartReducer(c, { type: 'add', item: tea2('a', 'หวานน้อย') }, id);
    c = cartReducer(c, { type: 'add', item: tea2('b', 'ไข่มุก', 10) }, id);
    expect(c.lines.map((l) => [lineLabel(l), l.qty, l.unitPrice])).toEqual([
      ['ชาเย็น · หวานน้อย', 2, baht(45)],
      ['ชาเย็น · ไข่มุก', 1, baht(55)],
    ]);
    const o = cartToSyncOrder(c, { tenantId: 't', branchId: 'b', deviceId: 'd' }, () => 'o');
    expect(o.items.map((i) => [i.name, i.unit_price, i.modifiers])).toEqual([
      ['ชาเย็น · หวานน้อย', 45, ['a']],
      ['ชาเย็น · ไข่มุก', 55, ['b']],
    ]);
    expect(cartToQrItems(c).map((i) => i.modifierIds)).toEqual([['a'], ['b']]);
  });
});

describe('cartToSyncOrder', () => {
  it('uses line ids as item ids and converts satang to baht', () => {
    const c = cartReducer(cartReducer(emptyCart('takeaway'), { type: 'add', item: padThai }, id), { type: 'add', item: tea }, id);
    const o = cartToSyncOrder(c, { tenantId: 't', branchId: 'b', deviceId: 'pos-1', now: new Date(0) }, () => 'order-1');
    expect(o.order).toMatchObject({ id: 'order-1', channel: 'takeaway', pay_timing: 'before', device_id: 'pos-1' });
    expect(o.items.map((i) => [i.id, i.unit_price])).toEqual([[c.lines[0]!.id, 89], [c.lines[1]!.id, 45]]);
  });
  it('refuses an empty cart', () => {
    expect(() => cartToSyncOrder(emptyCart(), { tenantId: 't', branchId: 'b', deviceId: 'd' })).toThrow();
  });
});

describe('cartToQrItems', () => {
  it('sends ids, capped quantities and trimmed notes only', () => {
    let c = emptyCart();
    c = cartReducer(c, { type: 'add', item: { menuItemId: 'm1', name: 'A', price: baht(50), stationKey: null } }, () => 'l1');
    c = cartReducer(c, { type: 'setQty', lineId: 'l1', qty: 30 });
    c = cartReducer(c, { type: 'setNote', lineId: 'l1', note: '  ไม่เผ็ด ' });
    expect(cartToQrItems(c)).toEqual([{ id: 'l1', menuItemId: 'm1', qty: MAX_QR_LINE_QTY, note: 'ไม่เผ็ด', modifierIds: [] }]);
  });
});

describe('channel prices', () => {
  const chicken = { menuItemId: 'm-chicken', name: 'ข้าวมันไก่', price: 5000, takeawayPrice: 5500, deliveryPrice: 6500, stationKey: null };
  const seq = () => {
    let n = 0;
    return () => `id-${++n}`;
  };

  it('prices a new line for the cart channel', () => {
    const cart = cartReducer(emptyCart('takeaway'), { type: 'add', item: chicken }, seq());
    expect(cart.lines[0]!.unitPrice).toBe(5500);
  });

  it('re-prices every line (with its add-ons) when the channel changes', () => {
    const egg = { groupId: 'g', optionId: 'o', name: 'ไข่ดาว', price: 1000 };
    let cart = cartReducer(emptyCart(), { type: 'add', item: { ...chicken, modifiers: [egg] } }, seq());
    expect(cart.lines[0]!.unitPrice).toBe(6000);
    cart = cartReducer(cart, { type: 'setChannel', channel: 'delivery' });
    expect(cart.lines[0]!.unitPrice).toBe(7500);
    cart = cartReducer(cart, { type: 'setChannel', channel: 'dine_in' });
    expect(cart.lines[0]!.unitPrice).toBe(6000);
  });

  it('items without channel prices keep the dine-in price', () => {
    let cart = cartReducer(emptyCart(), { type: 'add', item: { menuItemId: 'w', name: 'น้ำ', price: 1000, stationKey: null } }, seq());
    cart = cartReducer(cart, { type: 'setChannel', channel: 'delivery' });
    expect(cart.lines[0]!.unitPrice).toBe(1000);
  });
});
