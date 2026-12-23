"use client";
import { useEffect, useState } from "react";
import { newId } from "@rm/restaurant";
import * as subscriptionApi from "../api-client";
import type { SubscriptionPayment } from "../schema";

/** A payment in progress: asks for its state every few seconds until it is decided. */
export function usePayment(initialId: string | null) {
  const [payment, setPayment] = useState<SubscriptionPayment | null>(null);
  const [id, setId] = useState(initialId);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState("");
  const decided = payment !== null && payment.id === id && payment.status !== "pending";

  useEffect(() => {
    if (!id || decided) return;
    const ctrl = new AbortController();
    const ask = () => subscriptionApi.fetchPayment(id, ctrl.signal).then(
      (p) => { setPayment(p); setError(null); },
      (err: unknown) => { if (!ctrl.signal.aborted) setError(err instanceof Error ? err.message : "ตรวจสถานะไม่ได้"); },
    );
    void ask();
    const timer = setInterval(() => { if (document.visibilityState === "visible") void ask(); }, 4000);
    return () => { ctrl.abort(); clearInterval(timer); };
  }, [id, decided, round]);

  return {
    payment, error, waiting: id !== null && !decided,
    follow: (p: SubscriptionPayment) => { setPayment(p); setId(p.id); setError(null); },
    reset: () => { setPayment(null); setId(null); setError(null); },
    retry: () => setRound(newId()),
  };
}
