"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { orderRef } from "@rm/restaurant";
import { useToast } from "@/components/ui";
import type { RejectedOrder } from "../lib/idb-queue-store";
import type { useOrderQueue } from "./use-order-queue";

type Queue = ReturnType<typeof useOrderQueue>;

/** Orders the server refused, kept on this device until someone fixes or discards them. Says so when a new one lands. */
export function useRejectedOrders({ rejected, rejectedOrders }: Pick<Queue, "rejected" | "rejectedOrders">) {
  const [orders, setOrders] = useState<RejectedOrder[]>([]);
  const toast = useToast();

  // The queue object is new on every render, but its functions all reach the same outbox.
  const list = useRef(rejectedOrders);

  const load = useCallback(async () => setOrders(await list.current()), []);

  useEffect(() => {
    let cancelled = false;
    void list.current().then((all) => {
      if (cancelled) return;
      setOrders(all);
      const latest = all.reduce<RejectedOrder | null>((a, b) => (a && a.rejectedAt > b.rejectedAt ? a : b), null);
      if (latest) toast.error(`ออร์เดอร์ #${orderRef(latest.entry.order.id)} ส่งไม่สำเร็จ`, latest.reason);
    });
    return () => {
      cancelled = true;
    };
  }, [rejected, toast]);

  return { orders, load };
}
