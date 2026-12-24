"use client";
import { useMemo, useState } from "react";
import { Button, Dialog, EmptyState, ErrorNotice, Icon } from "@/components/ui";
import { useWaitingAlarm } from "@/hooks/use-waiting-alarm";
import { cn } from "@/lib/cn";
import { clock, dayLabel } from "./constants";
import { usePreorders } from "./hooks/use-preorders";
import { PreorderCard } from "./ui/preorder-card";

/**
 * Orders ahead on the POS and the floor plan: calls staff for new ones and when it is time to cook,
 * otherwise a quiet line with the next one. Nothing when there are none.
 */
export function PreorderNotice({ tenantId, branchId, onDecided }: { tenantId: string; branchId: string; onDecided?: () => void }) {
  const { orders, reload, busy, error, clearError, decide } = usePreorders(branchId, onDecided);
  const [open, setOpen] = useState(false);
  // Accepted orders start calling when the kitchen should begin, new ones at once.
  const [checkedAt, setCheckedAt] = useState(() => Date.now());
  const calling = useMemo(() => orders
    .filter((o) => o.state === "waiting" || (o.state === "accepted" && Date.parse(o.kitchenAt) <= checkedAt))
    .map((o) => ({ id: `${o.id}:${o.state}`, createdAt: o.state === "waiting" ? o.createdAt : o.kitchenAt, state: o.state })), [orders, checkedAt]);
  const { now, urgent, canSound } = useWaitingAlarm(calling);
  if (now !== checkedAt) setCheckedAt(now);

  const fresh = calling.filter((c) => c.state === "waiting").length;
  const due = calling.length - fresh;
  const next = orders[0];
  const title = [fresh > 0 && `สั่งล่วงหน้าใหม่ ${fresh} รายการ`, due > 0 && `ถึงเวลาทำ ${due} รายการ`].filter(Boolean).join(" · ");

  return (
    <>
      <p role="alert" className="sr-only">{title && `${title}${urgent ? " รอนานแล้ว" : ""}`}</p>
      {next && (
        <section aria-label="ออร์เดอร์ล่วงหน้า"
          className={cn("flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-4",
            calling.length === 0 ? "border-stone-200 bg-white py-1.5" : urgent ? "border-red-800 bg-red-700 py-3 text-white" : "border-amber-300 bg-amber-100 py-3 text-amber-950")}>
          <span className="flex min-w-0 flex-1 basis-52 items-start gap-2">
            <Icon name={calling.length > 0 ? "bell" : "clock"} className="mt-1" />
            {calling.length === 0 ? (
              <span className="py-0.5">สั่งล่วงหน้า {orders.length} รายการ · ใกล้สุด {dayLabel(next.wantedAt, now)} {clock(next.wantedAt)} น.</span>
            ) : (
              <span>
                <span className="block text-lg font-semibold">{title}</span>
                <span className="block text-sm">
                  {fresh > 0 ? "ลูกค้ารอร้านกดรับ" : "กดส่งเข้าครัวเพื่อให้ทันเวลานัด"}{!canSound && " · แตะหน้าจอหนึ่งครั้งเพื่อเปิดเสียงเตือน"}
                </span>
              </span>
            )}
          </span>
          <Button size={calling.length > 0 ? "lg" : "md"} variant={calling.length > 0 && !urgent ? "primary" : "secondary"} onClick={() => { reload(); setOpen(true); }}>
            {calling.length > 0 ? "ดูและรับออร์เดอร์" : "ดูรายการ"}
          </Button>
        </section>
      )}
      {open && (
        <Dialog open size="lg" title="ออร์เดอร์ล่วงหน้า" description="เรียงตามเวลานัด ยังไม่เข้าครัวจนกว่าจะกดรับหรือส่งเข้าครัว" onClose={() => { setOpen(false); clearError(); }}>
          {error && <div className="mb-3"><ErrorNotice message={error} /></div>}
          {orders.length === 0 ? <EmptyState icon="check-circle" title="ไม่มีออร์เดอร์ล่วงหน้าที่ค้างอยู่" /> : (
            <ul className="divide-y divide-stone-200">
              {orders.map((o) => (
                <PreorderCard key={o.id} order={o} now={now} busy={busy} checkoutHref={`/t/${tenantId}/b/${branchId}/checkout/${o.id}`}
                  onDecide={(body) => void decide(o, body)} />
              ))}
            </ul>
          )}
        </Dialog>
      )}
    </>
  );
}
