"use client";
import { useCallback } from "react";
import { useLocalFlag } from "@/hooks/use-local-flag";
import { formatKitchenTicket, lineLabel, orderRef, routeTickets, type Cart } from "@rm/restaurant";
import type { PosStation } from "../schema";
import { printText } from "@/lib/print";

const KEY = "rm-pos:print-tickets";

/** Print kitchen tickets straight from the POS for stations that use a printer. */
export function useKitchenPrinting(stations: PosStation[]) {
  const hasPrinters = stations.some((s) => s.output !== "screen");
  const [preferred, setEnabled] = useLocalFlag(KEY, true);
  const enabled = hasPrinters && preferred;

  const printOrder = useCallback(
    async (orderId: string, cart: Cart, where: string) => {
      if (!enabled || stations.length === 0) return;
      const { print } = routeTickets(
        cart.lines.map((l) => ({ id: l.id, name: lineLabel(l), qty: l.qty, stationKey: l.stationKey, note: l.note })),
        stations,
      );
      for (const ticket of print) {
        await printText(formatKitchenTicket(ticket, { orderRef: orderRef(orderId), where, at: new Date(), note: cart.note }));
      }
    },
    [enabled, stations],
  );

  return { hasPrinters, enabled, setEnabled, printOrder };
}
