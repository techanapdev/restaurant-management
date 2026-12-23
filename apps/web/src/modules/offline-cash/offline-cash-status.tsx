"use client";
import { isUnsynced } from "@rm/restaurant";
import { Button, Icon } from "@/components/ui";
import { useOfflineCash } from "./hooks/use-offline-cash";
import { openOfflineCash } from "./lib/paths";

/** Header button on the POS, floor and checkout: the way to take cash offline, and what still has to be sent. */
export function OfflineCashStatus({ sessionId }: { sessionId?: string }) {
  const { till, offline, payments } = useOfflineCash();
  const unsent = payments.filter(isUnsynced).length;
  if (!till || (!offline && unsent === 0)) return null;
  return (
    <Button size="sm" variant="secondary" onClick={() => openOfflineCash(till, sessionId)}>
      <Icon name={offline ? "wifi-off" : "clock"} size={16} />
      {offline ? "รับเงินสดออฟไลน์" : "เงินสดออฟไลน์"}
      {unsent > 0 && <span className="text-amber-700">รอส่ง {unsent}</span>}
    </Button>
  );
}
