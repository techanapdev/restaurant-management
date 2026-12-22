"use client";
import { useCallback, useReducer, useRef, useState } from "react";
import { cartCount, cartReducer, cartToQrItems, emptyCart, newId, type CartAction } from "@rm/restaurant";
import { failureStatus } from "@/lib/api/client";
import { placeQrOrder } from "../api-client";

export type SubmitResult = { ok: true } | { ok: false; message: string; closed: boolean };

/**
 * Customer cart. The order id is created on the first attempt and reused for
 * retries of the same cart, so a lost response never orders twice; editing
 * the cart starts a new order.
 */
export function useQrCart(token: string) {
  const [cart, dispatchCart] = useReducer((c: ReturnType<typeof emptyCart>, a: CartAction) => cartReducer(c, a), undefined, () =>
    emptyCart("qr"),
  );
  const [submitting, setSubmitting] = useState(false);
  const orderId = useRef<string | null>(null);

  const dispatch = useCallback((action: CartAction) => {
    orderId.current = null;
    dispatchCart(action);
  }, []);

  const submit = useCallback(async (): Promise<SubmitResult> => {
    if (cart.lines.length === 0) return { ok: false, message: "ยังไม่ได้เลือกเมนู", closed: false };
    orderId.current ??= newId();
    setSubmitting(true);
    try {
      await placeQrOrder(token, { orderId: orderId.current, items: cartToQrItems(cart), note: cart.note || null });
      orderId.current = null;
      dispatchCart({ type: "clear" });
      return { ok: true };
    } catch (err) {
      const status = failureStatus(err);
      return {
        ok: false,
        message: status === null ? "ส่งไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง" : err instanceof Error ? err.message : "ส่งไม่สำเร็จ",
        // 422 = rule refused (table not open, sold out, too fast): reload the menu.
        closed: status === 422,
      };
    } finally {
      setSubmitting(false);
    }
  }, [cart, token]);

  return { cart, dispatch, count: cartCount(cart), submitting, submit };
}
