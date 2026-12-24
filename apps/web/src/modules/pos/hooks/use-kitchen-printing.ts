"use client";
import { useCallback } from "react";
import { useLocalFlag } from "@/hooks/use-local-flag";
import { formatKitchenTicket, orderRef, routeTickets, slipsWithoutServer, type SyncOrder, type Ticket } from "@rm/restaurant";
import type { PosStation } from "../schema";
import { printText } from "@/lib/print";

const KEY = "rm-pos:print-tickets";

const itemsOf = (o: SyncOrder) =>
  o.items.map((i) => ({ id: i.id, name: i.name, qty: i.qty, stationKey: i.station_key ?? null, note: i.note }));

async function print(tickets: Ticket[], order: SyncOrder, where: string) {
  for (const t of tickets) {
    await printText(formatKitchenTicket(t, { orderRef: orderRef(order.order.id), where, at: new Date(order.order.client_created_at), note: order.order.note }));
  }
}

/**
 * Kitchen slips from this POS's own printer: for printer stations when the
 * branch has no print bridge, and for every station while an order can't be sent.
 */
export function useKitchenPrinting(stations: PosStation[], byBridge: boolean) {
  const hasPrinters = !byBridge && stations.some((s) => s.output !== "screen");
  const [preferred, setEnabled] = useLocalFlag(KEY, true);
  const enabled = hasPrinters && preferred;

  const printOrder = useCallback(
    async (order: SyncOrder, where: string) => {
      if (!enabled) return;
      await print(routeTickets(itemsOf(order), stations).print, order, where);
    },
    [enabled, stations],
  );
  /** Everything the kitchen can't see because the order is still on this device. */
  const printUnsent = useCallback(
    (order: SyncOrder) => print(slipsWithoutServer(itemsOf(order), stations), order, order.where ?? ""),
    [stations],
  );

  return { hasPrinters, enabled, setEnabled, printOrder, printUnsent };
}
