import { computeBill, type BillPolicy, type BillTotals } from './billing';
import { newId } from './ids';
import type { Satang } from './money';
import type { OrderChannel, SyncOrder } from './offline';

/** A menu item as the POS sees it (from the branch menu). */
export interface MenuEntry {
  menuItemId: string;
  name: string;
  price: Satang;
  stationKey: string | null;
}

export interface CartLine {
  /** Becomes order_items.id, so a resent order never duplicates its items. */
  id: string;
  menuItemId: string;
  name: string;
  unitPrice: Satang;
  stationKey: string | null;
  qty: number;
  note: string;
}

export interface Cart {
  lines: CartLine[];
  channel: OrderChannel;
  note: string;
}

export type CartAction =
  | { type: 'add'; item: MenuEntry }
  | { type: 'setQty'; lineId: string; qty: number }
  | { type: 'setNote'; lineId: string; note: string }
  | { type: 'setChannel'; channel: OrderChannel }
  | { type: 'setOrderNote'; note: string }
  | { type: 'clear' };

export const MAX_LINE_QTY = 99;

export const emptyCart = (channel: OrderChannel = 'dine_in'): Cart => ({ lines: [], channel, note: '' });

/** Pure reducer: same item without a note stacks onto one line. */
export function cartReducer(cart: Cart, action: CartAction, makeId: () => string = newId): Cart {
  switch (action.type) {
    case 'add': {
      const existing = cart.lines.find((l) => l.menuItemId === action.item.menuItemId && l.note === '');
      if (existing) {
        return cartReducer(cart, { type: 'setQty', lineId: existing.id, qty: existing.qty + 1 }, makeId);
      }
      const line: CartLine = {
        id: makeId(),
        menuItemId: action.item.menuItemId,
        name: action.item.name,
        unitPrice: action.item.price,
        stationKey: action.item.stationKey,
        qty: 1,
        note: '',
      };
      return { ...cart, lines: [...cart.lines, line] };
    }
    case 'setQty': {
      const qty = Math.min(MAX_LINE_QTY, Math.max(0, Math.trunc(action.qty)));
      const lines =
        qty === 0
          ? cart.lines.filter((l) => l.id !== action.lineId)
          : cart.lines.map((l) => (l.id === action.lineId ? { ...l, qty } : l));
      return { ...cart, lines };
    }
    case 'setNote':
      return {
        ...cart,
        lines: cart.lines.map((l) => (l.id === action.lineId ? { ...l, note: action.note.slice(0, 200) } : l)),
      };
    case 'setChannel':
      return { ...cart, channel: action.channel };
    case 'setOrderNote':
      return { ...cart, note: action.note.slice(0, 500) };
    case 'clear':
      return emptyCart(cart.channel);
  }
}

export const cartTotals = (cart: Cart, policy: BillPolicy): BillTotals =>
  computeBill(cart.lines.map((l) => ({ qty: l.qty, unitPrice: l.unitPrice })), policy);

export const cartCount = (cart: Cart): number => cart.lines.reduce((n, l) => n + l.qty, 0);

export interface OrderContext {
  tenantId: string;
  branchId: string;
  deviceId: string;
  sessionId?: string | null;
  payTiming?: 'before' | 'after';
  now?: Date;
}

/** Freeze a cart into the payload the server's sync_orders accepts. */
export function cartToSyncOrder(cart: Cart, ctx: OrderContext, makeId: () => string = newId): SyncOrder {
  if (cart.lines.length === 0) throw new Error('cart is empty');
  return {
    order: {
      id: makeId(),
      tenant_id: ctx.tenantId,
      branch_id: ctx.branchId,
      session_id: ctx.sessionId ?? null,
      channel: cart.channel,
      pay_timing: ctx.payTiming ?? (cart.channel === 'dine_in' ? 'after' : 'before'),
      device_id: ctx.deviceId,
      note: cart.note || null,
      client_created_at: (ctx.now ?? new Date()).toISOString(),
    },
    items: cart.lines.map((l) => ({
      id: l.id,
      menu_item_id: l.menuItemId,
      name: l.name,
      qty: l.qty,
      unit_price: l.unitPrice / 100,
      station_key: l.stationKey,
      note: l.note || null,
    })),
  };
}

/** Most of one item a customer may order at once by QR (staff can take more). */
export const MAX_QR_LINE_QTY = 20;

/**
 * Lines for a customer (QR) order. Only ids, quantities and notes are sent:
 * the server looks up names and prices itself.
 */
export function cartToQrItems(cart: Cart): Array<{ id: string; menuItemId: string; qty: number; note: string | null }> {
  return cart.lines.map((l) => ({
    id: l.id,
    menuItemId: l.menuItemId,
    qty: Math.min(l.qty, MAX_QR_LINE_QTY),
    note: l.note.trim() || null,
  }));
}
