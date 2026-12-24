"use client";
import { useCallback, useReducer, useRef, useState } from "react";
import { cartReducer, cartToQrItems, emptyCart, newId, type CartAction } from "@rm/restaurant";
import { ApiRequestError, NetworkError } from "@/lib/api/client";
import * as preorderApi from "../api-client";
import type { PreorderMode } from "../constants";
import type { PlacePreorderBody } from "../schema";

export type PreorderDetailsInput = Pick<PlacePreorderBody, "wantedAt" | "name" | "phone" | "address" | "note" | "website">;
export type FieldErrors = Partial<Record<string, string>>;
export type PlaceResult =
  | { ok: true; token: string | null }
  /** `stale`: the time or a dish is gone, load the menu again. */
  | { ok: false; message: string | null; fields: FieldErrors; stale: boolean };

/**
 * The customer's cart and sending it. The order id is made on the first attempt and kept for
 * retries of the same cart, so a lost response never orders twice; editing the cart starts anew.
 */
export function usePreorderCart(branchId: string) {
  const [cart, dispatchCart] = useReducer((c: ReturnType<typeof emptyCart>, a: CartAction) => cartReducer(c, a), undefined, () => emptyCart("takeaway"));
  const [sending, setSending] = useState(false);
  const orderId = useRef<string | null>(null);

  const dispatch = useCallback((action: CartAction) => {
    orderId.current = null;
    dispatchCart(action);
  }, []);

  async function place(mode: PreorderMode, details: PreorderDetailsInput): Promise<PlaceResult> {
    orderId.current ??= newId();
    setSending(true);
    try {
      const { token } = await preorderApi.placePreorder(branchId, { ...details, id: orderId.current, mode, items: cartToQrItems(cart), consent: true });
      return { ok: true, token };
    } catch (err) {
      setSending(false); // on success the page is left: the button stays busy until then
      if (err instanceof ApiRequestError && err.body.issues?.length) {
        const fields: FieldErrors = {};
        for (const i of err.body.issues) fields[i.path.replace(/^body\./, "").split(".")[0]!] ??= i.message;
        return { ok: false, message: null, fields, stale: false };
      }
      return {
        ok: false, fields: {}, stale: err instanceof ApiRequestError && (err.status === 409 || err.status === 422),
        message: err instanceof NetworkError ? "ส่งไม่สำเร็จ เพราะเชื่อมต่ออินเทอร์เน็ตไม่ได้ ข้อมูลที่กรอกยังอยู่ ลองอีกครั้ง"
          : err instanceof ApiRequestError ? err.body.message : "ส่งไม่สำเร็จ ลองอีกครั้ง",
      };
    }
  }

  return { cart, dispatch, sending, place };
}
