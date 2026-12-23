import { describe, expect, it } from 'vitest';
import { cartReducer, emptyCart } from './cart';
import type { SyncOrder } from './offline';
import { soldOutInCart, stockList, withoutLines, type StockState } from './sold-out';

describe('soldOutInCart', () => {
  it('names each sold-out dish once', () => {
    let cart = emptyCart();
    const add = (menuItemId: string, name: string, optionId?: string) => {
      const modifiers = optionId ? [{ groupId: 'g', optionId, name: optionId, price: 0 }] : [];
      cart = cartReducer(cart, { type: 'add', item: { menuItemId, name, price: 100, stationKey: null, modifiers } });
    };
    add('a', 'ข้าวผัด', 'x');
    add('a', 'ข้าวผัด', 'y');
    add('b', 'ชาเย็น');
    expect(cart.lines).toHaveLength(3);
    expect(soldOutInCart(cart, new Set(['a']))).toEqual(['ข้าวผัด']);
    expect(soldOutInCart(cart, new Set())).toEqual([]);
  });
});

describe('withoutLines', () => {
  const order: SyncOrder = {
    order: { id: 'o', tenant_id: 't', branch_id: 'b', session_id: 's', channel: 'dine_in', client_created_at: '2026-01-01T00:00:00Z' },
    items: [{ id: '1', name: 'x', qty: 1, unit_price: 10 }, { id: '2', name: 'y', qty: 2, unit_price: 20 }],
  };
  it('keeps the order id and table', () => {
    expect(withoutLines(order, new Set(['1']))).toEqual({ order: order.order, items: [order.items[1]] });
    expect(order.items).toHaveLength(2);
  });
  it('is null when nothing is left', () => {
    expect(withoutLines(order, new Set(['1', '2']))).toBeNull();
  });
});

describe('stockList', () => {
  const item = (name: string, categoryId: string | null, state: StockState = 'available') => ({ name, categoryId, state });
  const items = [item('Thai tea', 'd'), item('ข้าวผัด', 'f'), item('Green Tea', 'd', 'today'), item('น้ำเปล่า', null, 'until_back')];
  const names = (search: string, categoryId: string | null = null) => stockList(items, { search, categoryId }).map((i) => i.name);
  it('puts sold-out dishes first and keeps menu order', () => {
    expect(names('')).toEqual(['Green Tea', 'น้ำเปล่า', 'Thai tea', 'ข้าวผัด']);
  });
  it('filters by name and category', () => {
    expect(names(' TEA ')).toEqual(['Green Tea', 'Thai tea']);
    expect(names('ข้าว', 'd')).toEqual([]);
    expect(names('', 'f')).toEqual(['ข้าวผัด']);
  });
});
