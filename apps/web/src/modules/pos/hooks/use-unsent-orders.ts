"use client";
import { useCallback, useEffect, useState } from "react";
import type { SyncOrder } from "@rm/restaurant";
import type { useOrderQueue } from "./use-order-queue";

/** Orders waiting on this device that the kitchen has not been told about. Empty while the connection works. */
export function useUnsentOrders(queue: ReturnType<typeof useOrderQueue>) {
  const { online, pending, waitingOrders, kitchenTold } = queue;
  const [orders, setOrders] = useState<SyncOrder[]>([]);

  const load = useCallback(async () => {
    const waiting = online || pending === 0 ? [] : await waitingOrders();
    setOrders(waiting.filter((o) => !o.order.ticket_printed_at));
  // The queue object is new on every render; its functions always reach the same queue.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, pending]);
  useEffect(() => {
    let current = true;
    void Promise.resolve().then(() => (current ? load() : undefined));
    return () => {
      current = false;
    };
  }, [load]);

  const told = async (orderId: string) => {
    const kept = await kitchenTold(orderId);
    await load();
    return kept;
  };
  return { orders, told };
}
