import type { Cart } from "@rm/restaurant";

const KEEP_MS = 3 * 60 * 60_000;
export interface SavedCart {
  cart: Cart;
  /** Set once sending was tried: the same id is used again, so nothing is ordered twice. */
  orderId: string | null;
}

const keyOf = (table: string) => `rm-qr:cart:${table}`;

/** The guest's cart on their own phone, so a reload or a lost signal does not empty it. */
export const savedCart = {
  read(table: string): SavedCart | null {
    try {
      const raw = localStorage.getItem(keyOf(table));
      if (!raw) return null;
      const s = JSON.parse(raw) as SavedCart & { at: number };
      return Date.now() - s.at < KEEP_MS && Array.isArray(s.cart?.lines) ? { cart: s.cart, orderId: s.orderId } : null;
    } catch {
      return null;
    }
  },
  write(table: string, value: SavedCart) {
    try {
      if (value.cart.lines.length === 0) localStorage.removeItem(keyOf(table));
      else localStorage.setItem(keyOf(table), JSON.stringify({ ...value, at: Date.now() }));
    } catch {
      // Storage off: the cart lives as long as the page.
    }
  },
};
