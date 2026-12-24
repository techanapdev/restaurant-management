"use client";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { cartCount, cartReducer, cartToQrItems, emptyCart, newId, type CartAction } from "@rm/restaurant";
import { failureStatus } from "@/lib/api/client";
import type { QrSource } from "../api-client";
import { savedCart } from "../lib/saved-cart";

export type SubmitResult = { ok: true; waiting: boolean } | { ok: false; message: string; closed: boolean };
/** idle, sending, or waiting for the signal to come back and sending again by itself. */
export type SendState = "idle" | "sending" | "retrying";

const RETRY_MS = 4_000;
const GIVE_UP_MS = 5 * 60_000;

/**
 * Customer cart. The order id is created on the first attempt and reused for
 * retries of the same cart, so a lost response never orders twice; editing
 * the cart starts a new order. Without an answer it keeps trying for a few
 * minutes, until the guest stops it.
 */
export function useQrCart({ key, place, keepCart }: Pick<QrSource, "key" | "place" | "keepCart">) {
  const [saved] = useState(() => (keepCart && typeof window !== "undefined" ? savedCart.read(key) : null));
  const [cart, dispatchCart] = useReducer((c: ReturnType<typeof emptyCart>, a: CartAction) => cartReducer(c, a), undefined, () =>
    saved?.cart ?? emptyCart("qr"),
  );
  const [state, setState] = useState<SendState>("idle");
  const orderId = useRef<string | null>(saved?.orderId ?? null);
  const sending = useRef(false);
  const stopped = useRef(false);

  useEffect(() => {
    if (keepCart) savedCart.write(key, { cart, orderId: orderId.current });
  }, [keepCart, key, cart]);
  useEffect(() => () => {
    stopped.current = true;
  }, []);

  const dispatch = useCallback((action: CartAction) => {
    if (sending.current) return; // what is on its way must stay what the guest sees
    orderId.current = null;
    dispatchCart(action);
  }, []);

  const submit = useCallback(async (): Promise<SubmitResult> => {
    if (cart.lines.length === 0) return { ok: false, message: "ยังไม่ได้เลือกเมนู", closed: false };
    if (sending.current) return { ok: false, message: "กำลังส่งอยู่", closed: false };
    orderId.current ??= newId();
    if (keepCart) savedCart.write(key, { cart, orderId: orderId.current });
    sending.current = true;
    stopped.current = false;
    setState("sending");
    const body = { orderId: orderId.current, items: cartToQrItems(cart), note: cart.note || null };
    const giveUpAt = Date.now() + GIVE_UP_MS;
    try {
      for (;;) {
        try {
          const placed = await place(body);
          orderId.current = null;
          dispatchCart({ type: "clear" });
          return { ok: true, waiting: placed.status === "waiting" };
        } catch (err) {
          const status = failureStatus(err);
          if (status !== null) {
            // 422 = rule refused (table not open, sold out, too fast): reload the menu.
            return { ok: false, message: err instanceof Error ? err.message : "ส่งไม่สำเร็จ", closed: status === 422 };
          }
        }
        if (keepCart && !stopped.current && Date.now() < giveUpAt) {
          setState("retrying");
          await new Promise((r) => setTimeout(r, RETRY_MS));
        }
        if (!keepCart || stopped.current || Date.now() >= giveUpAt) {
          return { ok: false, closed: false, message: "ยังไม่มีคำตอบจากร้าน ถามพนักงานก่อนว่าได้รับออร์เดอร์นี้ไหม แล้วค่อยลองส่งใหม่" };
        }
      }
    } finally {
      sending.current = false;
      setState("idle");
    }
  }, [cart, key, keepCart, place]);

  const stop = useCallback(() => {
    stopped.current = true;
  }, []);

  return { cart, dispatch, count: cartCount(cart), state, submit, stop };
}
