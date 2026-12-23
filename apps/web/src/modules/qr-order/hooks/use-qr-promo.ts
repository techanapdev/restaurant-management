"use client";
import { useState } from "react";
import { useLiveQuery } from "@/hooks/use-live-query";
import { fetchQrPromo, setQrPromoCode } from "../api-client";

/** The table's promotion code: what was entered, and entering or removing one. */
export function useQrPromo(token: string) {
  const { data, setData, reload } = useLiveQuery(`promo:${token}`, (s) => fetchQrPromo(token, s), null, 30_000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Resolves true when the code was accepted (or removed). */
  async function set(code: string | null): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      const result = await setQrPromoCode(token, code);
      if (!result.ok) {
        setError(result.message);
        return false;
      }
      setData((prev) => (prev ? { ...prev, entered: code === null || !("code" in result) ? null : result } : prev));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "ใส่โค้ดไม่สำเร็จ");
      return false;
    } finally {
      setBusy(false);
      reload();
    }
  }
  return { promo: data, busy, error, set };
}
