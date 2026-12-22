"use client";
import { useMemo, useReducer } from "react";
import { cartCount, cartReducer, cartTotals, emptyCart, type BillPolicy, type CartAction } from "@rm/restaurant";

/** Cart state on top of the pure reducer in @rm/restaurant. */
export function useCart(policy: BillPolicy) {
  const [cart, dispatch] = useReducer((c: ReturnType<typeof emptyCart>, a: CartAction) => cartReducer(c, a), undefined, () =>
    emptyCart("dine_in"),
  );
  const totals = useMemo(() => cartTotals(cart, policy), [cart, policy]);
  return { cart, dispatch, totals, count: cartCount(cart) };
}
