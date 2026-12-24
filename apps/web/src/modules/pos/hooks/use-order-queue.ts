"use client";
import { useSyncExternalStore } from "react";
import { failureStatus } from "@/lib/api/client";
import { useOnline } from "@/hooks/use-online";
import { syncOrders } from "@/modules/orders/api-client";
import { IdbQueueStore } from "../lib/idb-queue-store";
import { INITIAL_OUTBOX_STATE, OrderOutbox } from "../lib/order-outbox";

// One outbox per browser tab: every POS screen in the tab shares the same queue.
let outbox: OrderOutbox | null = null;
const getOutbox = () =>
  (outbox ??= new OrderOutbox(new IdbQueueStore(), async (batch) => (await syncOrders(batch)).results, failureStatus));

/** Queue state for the UI plus `enqueue`. See OrderOutbox for the behaviour. */
export function useOrderQueue() {
  const box = typeof window === "undefined" ? null : getOutbox();
  const state = useSyncExternalStore(
    box?.subscribe ?? noopSubscribe,
    box?.getSnapshot ?? initial,
    initial,
  );
  const online = useOnline();
  return {
    ...state,
    online,
    enqueue: (order: Parameters<OrderOutbox["enqueue"]>[0]) => getOutbox().enqueue(order),
    flush: () => getOutbox().flush(),
    waitingOrders: () => getOutbox().waitingOrders(),
    kitchenTold: (orderId: string) => getOutbox().kitchenTold(orderId),
    rejectedOrders: () => getOutbox().rejectedOrders(),
    resend: (order: Parameters<OrderOutbox["resend"]>[0]) => getOutbox().resend(order),
    discardRejected: (orderId: string) => getOutbox().discardRejected(orderId),
    uploadNow: (orderId: string) => getOutbox().uploadNow(orderId),
  };
}

const noopSubscribe = () => () => {};
const initial = () => INITIAL_OUTBOX_STATE;
