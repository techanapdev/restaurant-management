"use client";
import { useState } from "react";
import { otherPrinters, printAlertAnnouncement, type PrintAlert } from "@rm/restaurant";
import { useNow } from "@/hooks/use-now";
import { usePrintAlerts } from "./hooks/use-print-alerts";
import { OtherPrinterDialog } from "./ui/other-printer-dialog";
import { PrintAlertBanner } from "./ui/print-alert-banner";

/**
 * Tells the people at a branch that a slip did not print, on the POS, checkout
 * and kitchen screens. Stays until the slip prints or someone deals with it.
 */
export function PrintAlerts({ branchId, className }: { branchId: string; className?: string }) {
  const { alerts, busy, reprint, reroute, acknowledge } = usePrintAlerts(branchId);
  const now = useNow();
  const [moving, setMoving] = useState<PrintAlert | null>(null);
  const items = alerts?.items ?? [];

  return (
    <>
      {/* Always on the page, so a new alert is read out once, when its text changes. */}
      <p role="alert" className="sr-only">{printAlertAnnouncement(items)}</p>
      {alerts && items.length > 0 && (
        <PrintAlertBanner className={className} items={items} bridgeOnline={alerts.bridgeOnline} now={now} busy={busy}
          canMove={(item) => otherPrinters(item, alerts.printers).length > 0}
          onReprint={(item) => reprint(item.id)} onMove={setMoving} onAcknowledge={acknowledge} />
      )}
      {moving && alerts && (
        <OtherPrinterDialog item={moving} printers={otherPrinters(moving, alerts.printers)} busy={busy} onClose={() => setMoving(null)}
          onPick={(printer) => { setMoving(null); reroute(moving.id, printer); }} />
      )}
    </>
  );
}
