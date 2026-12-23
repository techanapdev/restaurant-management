"use client";
import { useLiveQuery } from "@/hooks/use-live-query";
import { fetchSessionOrders } from "../api-client";

/** The party's orders, loaded when a dialog needs them. */
export function useSessionOrders(sessionId: string) {
  const { data: orders, error, reload } = useLiveQuery(`session-orders:${sessionId}`, (signal) => fetchSessionOrders(sessionId, signal), null, 60_000);
  return { orders, error, reload };
}
