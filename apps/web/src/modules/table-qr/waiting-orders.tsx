"use client";
import { useState } from "react";
import { Button, Dialog, EmptyState, ErrorNotice, Icon } from "@/components/ui";
import { useNow } from "@/hooks/use-now";
import type { WaitingOrders } from "./hooks/use-waiting-orders";
import { WaitingOrderCard } from "./ui/waiting-order-card";

export { useWaitingOrders } from "./hooks/use-waiting-orders";

/**
 * Tells staff that a table's first QR order waits for them, and lets them take
 * it. Shown on the floor plan, the POS and checkout; nothing when none waits.
 */
export function WaitingOrdersNotice({ waiting }: { waiting: WaitingOrders }) {
  const { orders, busy, error, clearError, decide } = waiting;
  const [open, setOpen] = useState(false);
  const now = useNow();
  const labels = [...new Set(orders.map((o) => o.label))];
  const places = `โต๊ะ ${labels.slice(0, 4).join(", ")}${labels.length > 4 ? ` และอีก ${labels.length - 4}` : ""}`;

  return (
    <>
      {/* Always on the page, so a new order is read out when the text changes. */}
      <p role="alert" className="sr-only">{orders.length > 0 ? `ออร์เดอร์จาก QR รอรับ ${orders.length} รายการ ${places}` : ""}</p>
      {orders.length > 0 && (
        <section aria-label="ออร์เดอร์จาก QR ที่รอรับ"
          className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span className="flex min-w-0 flex-1 basis-52 items-start gap-2">
            <Icon name="bell" className="mt-px" />
            <span><span className="font-semibold">ออร์เดอร์จาก QR รอรับ {orders.length} รายการ</span> · {places}</span>
          </span>
          <Button size="sm" onClick={() => setOpen(true)}>ดูและรับออร์เดอร์</Button>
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
