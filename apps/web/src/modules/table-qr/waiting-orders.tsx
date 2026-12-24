"use client";
import { useState } from "react";
import { waitedLabel } from "@rm/restaurant";
import { Button, Dialog, EmptyState, ErrorNotice, Icon } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useWaitingAlarm } from "@/hooks/use-waiting-alarm";
import type { WaitingOrders } from "./hooks/use-waiting-orders";
import { WaitingOrderCard } from "./ui/waiting-order-card";

export { useWaitingOrders } from "./hooks/use-waiting-orders";

/**
 * Tells staff that a table's first QR order waits for them, and lets them take
 * it. Shown on the floor plan, the POS and checkout; nothing when none waits.
 * Turns red and louder once someone has waited long.
 */
export function WaitingOrdersNotice({ waiting }: { waiting: WaitingOrders }) {
  const { orders, busy, error, clearError, decide } = waiting;
  const [open, setOpen] = useState(false);
  const { now, urgent, canSound } = useWaitingAlarm(orders);
  const oldest = orders[0];
  const labels = [...new Set(orders.map((o) => o.label))];
  const places = `โต๊ะ ${labels.slice(0, 4).join(", ")}${labels.length > 4 ? ` และอีก ${labels.length - 4}` : ""}`;

  return (
    <>
      {/* Always on the page, so a new order is read out when the text changes. */}
      <p role="alert" className="sr-only">{orders.length > 0 ? `ออร์เดอร์จาก QR รอรับ ${orders.length} รายการ ${places}${urgent ? " รอนานแล้ว" : ""}` : ""}</p>
      {oldest && (
        <section aria-label="ออร์เดอร์จาก QR ที่รอรับ"
          className={cn("flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-4 py-3",
            urgent ? "border-red-800 bg-red-700 text-white" : "border-amber-300 bg-amber-100 text-amber-950")}>
          <span className="flex min-w-0 flex-1 basis-52 items-start gap-2">
            <Icon name="bell" className="mt-1" />
            <span>
              <span className="block text-lg font-semibold">{places} รอรับออร์เดอร์</span>
              <span className="block text-sm">
                {orders.length} ออร์เดอร์จาก QR ยังไม่เข้าครัว · รอมาแล้ว {waitedLabel(oldest.createdAt, now)}
                {!canSound && " · แตะหน้าจอหนึ่งครั้งเพื่อเปิดเสียงเตือน"}
              </span>
            </span>
          </span>
          <Button size="lg" variant={urgent ? "secondary" : "primary"} onClick={() => setOpen(true)}>ดูและรับออร์เดอร์</Button>
        </section>
      )}
      {open && (
        <Dialog open title="ออร์เดอร์จาก QR ที่รอรับ" description="ยังไม่เข้าครัวและยังไม่คิดเงินจนกว่าจะกดรับ"
          onClose={() => { setOpen(false); clearError(); }}>
          {error && <div className="mb-3"><ErrorNotice message={error} /></div>}
          {orders.length === 0 ? <EmptyState icon="check-circle" title="ไม่มีออร์เดอร์ที่รอรับแล้ว" /> : (
            <ul className="divide-y divide-stone-200">
              {orders.map((o) => (
                <WaitingOrderCard key={o.id} order={o} now={now} busy={busy}
                  onAccept={() => void decide(o, true)} onRefuse={(reason) => void decide(o, false, reason)} />
              ))}
            </ul>
          )}
        </Dialog>
      )}
    </>
  );
}
