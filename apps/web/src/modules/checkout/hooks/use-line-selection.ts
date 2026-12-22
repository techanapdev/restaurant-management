"use client";
import { useCallback, useState } from "react";

/** Which bill lines (and how much of each) are picked to move to a new bill. */
export function useLineSelection() {
  const [billId, setBillId] = useState<string | null>(null);
  const [picked, setPicked] = useState<ReadonlyMap<string, number>>(new Map());

  const start = useCallback((id: string) => {
    setBillId(id);
    setPicked(new Map());
  }, []);
  const cancel = useCallback(() => {
    setBillId(null);
    setPicked(new Map());
  }, []);
  const set = useCallback((lineId: string, qty: number) => {
    setPicked((m) => {
      const next = new Map(m);
      if (qty > 0) next.set(lineId, qty);
      else next.delete(lineId);
      return next;
    });
  }, []);

  return { billId, picked, start, cancel, set };
}
