import { computeBill, type BillPolicy, type BillTotals } from './billing';
import { DELIVERY_REF_MAX, type DeliveryApp } from './delivery-apps';
import { newId } from './ids';
import type { Satang } from './money';
import { modifierKey, modifiersPrice, withModifiers, type ChosenModifier } from './modifiers';
import type { OrderChannel, SyncOrder } from './offline';
import { priceFor, type ChannelPrices } from './pricing';

/** A menu item as the POS sees it (from the branch menu). */
export interface MenuEntry {
  menuItemId: string;
  name: string;
  /** Dine-in price. */
  price: Satang;
  /** Takeaway / delivery prices when they differ (null: same as dine-in). */
  takeawayPrice?: Satang | null;
  deliveryPrice?: Satang | null;
  stationKey: string | null;
  /** Chosen options (sweetness, toppings…); their prices add to the line. */
  modifiers?: ChosenModifier[];
}

export interface CartLine {
  /** Becomes order_items.id, so a resent order never duplicates its items. */
  id: string;
  menuItemId: string;
  /** The menu name, without the choices. */
  name: string;
  modifiers: ChosenModifier[];
  /** The item's prices per channel, so switching channel re-prices the line. */
  prices: ChannelPrices;
  /** Menu price for the cart's channel plus the chosen options' prices. */
  unitPrice: Satang;
  stationKey: string | null;
  qty: number;
  note: string;
}

/** "ชาไทยเย็น · หวานน้อย": what the cart, the kitchen and the bill show. */
export const lineLabel = (l: Pick<CartLine, 'name' | 'modifiers'>): string => withModifiers(l.name, l.modifiers);

export interface Cart {
  lines: CartLine[];
  channel: OrderChannel;
  /** Delivery only: the app the order came through, and its number there. */
  delivery?: { app: DeliveryApp; ref: string } | null;
  note: string;
}

export type CartAction =
  | { type: 'add'; item: MenuEntry }
  | { type: 'setQty'; lineId: string; qty: number }
  | { type: 'setNote'; lineId: string; note: string }
  | { type: 'setChannel'; channel: OrderChannel }
  | { type: 'setDelivery'; delivery: { app: DeliveryApp; ref: string } | null }
  | { type: 'setOrderNote'; note: string }
  | { type: 'clear' };

export const MAX_LINE_QTY = 99;

export const emptyCart = (channel: OrderChannel = 'dine_in'): Cart => ({ lines: [], channel, note: '' });

/** Pure reducer: the same item with the same choices and no note stacks onto one line. */
export function cartReducer(cart: Cart, action: CartAction, makeId: () => string = newId): Cart {
  switch (action.type) {
    case 'add': {
      const mods = action.item.modifiers ?? [];
      const key = modifierKey(mods);
      const existing = cart.lines.find(
        (l) => l.menuItemId === action.item.menuItemId && l.note === '' && modifierKey(l.modifiers) === key,
      );
      if (existing) {
        return cartReducer(cart, { type: 'setQty', lineId: existing.id, qty: existing.qty + 1 }, makeId);
      }
      const prices: ChannelPrices = {
        dineIn: action.item.price,
        takeaway: action.item.takeawayPrice ?? null,
        delivery: action.item.deliveryPrice ?? null,
      };
      const line: CartLine = {
        id: makeId(),
        menuItemId: action.item.menuItemId,
        name: action.item.name,
        modifiers: mods,
        prices,
        unitPrice: priceFor(prices, cart.channel) + modifiersPrice(mods),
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
      return {
        ...cart,
        channel: action.channel,
        delivery: action.channel === 'delivery' ? cart.delivery : null,
        lines: cart.lines.map((l) => ({ ...l, unitPrice: priceFor(l.prices, action.channel) + modifiersPrice(l.modifiers) })),
      };
    case 'setDelivery':
      return { ...cart, delivery: action.delivery && { app: action.delivery.app, ref: action.delivery.ref.slice(0, DELIVERY_REF_MAX) } };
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
      ...(cart.channel === 'delivery' && cart.delivery
        ? { delivery_app: cart.delivery.app, delivery_ref: cart.delivery.ref.trim() || null } : {}),
      pay_timing: ctx.payTiming ?? (cart.channel === 'dine_in' ? 'after' : 'before'),
      device_id: ctx.deviceId,
      note: cart.note || null,
      client_created_at: (ctx.now ?? new Date()).toISOString(),
    },
    items: cart.lines.map((l) => ({
      id: l.id,
      menu_item_id: l.menuItemId,
      name: lineLabel(l),
      qty: l.qty,
      unit_price: l.unitPrice / 100,
      station_key: l.stationKey,
      note: l.note || null,
      // Only ids: the server checks them and decides names and prices.
      modifiers: l.modifiers.map((m) => m.optionId),
    })),
  };
}

/** Most of one item a customer may order at once by QR (staff can take more). */
export const MAX_QR_LINE_QTY = 20;

/**
 * Lines for a customer (QR) order. Only ids, quantities and notes are sent:
 * the server looks up names and prices itself.
 */
export function cartToQrItems(
  cart: Cart,
): Array<{ id: string; menuItemId: string; qty: number; note: string | null; modifierIds: string[] }> {
  return cart.lines.map((l) => ({
    id: l.id,
    menuItemId: l.menuItemId,
    modifierIds: l.modifiers.map((m) => m.optionId),
    qty: Math.min(l.qty, MAX_QR_LINE_QTY),
    note: l.note.trim() || null,
  }));
}
