"use client";
import { useState } from "react";
import { orderRef, type SyncOrder } from "@rm/restaurant";
import { Button, Dialog, EmptyState, Icon, useToast } from "@/components/ui";
import { time } from "@/lib/format";
import type { useOrderQueue } from "./hooks/use-order-queue";
import { useUnsentOrders } from "./hooks/use-unsent-orders";

/**
 * While the connection is down the kitchen gets nothing from the server: says
 * how many orders it is missing, and hands them over by slip or by word. An
 * order marked as handed over is not printed again when it is finally sent.
 */
export function UnsentOrdersNotice({ queue, onPrint }: {
  queue: ReturnType<typeof useOrderQueue>;
  onPrint: (order: SyncOrder) => Promise<void>;
}) {
  const { orders, told } = useUnsentOrders(queue);
  const [open, setOpen] = useState(false);
  const toast = useToast();

  async function handOver(order: SyncOrder) {
    const kept = await told(order.order.id).catch(() => null);
    if (kept === null) toast.error("บันทึกไม่สำเร็จ", "ลองอีกครั้ง");
    else if (!kept) toast.info(`#${orderRef(order.order.id)} ส่งเข้าระบบไปแล้ว`, "ครัวอาจได้ใบนี้ซ้ำ บอกครัวให้ทำครั้งเดียว");
  }

  return (
    <>
      {orders.length > 0 && (
        <section role="alert" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-amber-300 bg-amber-100 px-4 py-3 text-amber-950">
          <span className="flex min-w-0 flex-1 basis-52 items-start gap-2">
            <Icon name="alert" className="mt-1" />
            <span>
              <span className="block text-lg font-semibold">ครัวยังไม่ได้รับ {orders.length} ออร์เดอร์</span>
              <span className="block text-sm">เน็ตหลุด พิมพ์ใบครัวจากเครื่องนี้หรือบอกครัวเองก่อน</span>
            </span>
          </span>
          <Button size="lg" onClick={() => setOpen(true)}>ดูและส่งให้ครัว</Button>
        </section>
      )}
      <Dialog open={open} size="lg" title="ออร์เดอร์ที่ครัวยังไม่ได้รับ" onClose={() => setOpen(false)}
        description="ออร์เดอร์อยู่ในเครื่องนี้ครบ ระบบจะส่งขึ้นบิลให้เองเมื่อเน็ตกลับมา">
        {orders.length === 0 ? <EmptyState icon="check-circle" title="ครัวได้รับครบแล้ว" /> : (
          <ul className="divide-y divide-stone-200">
            {orders.map((o) => (
              <li key={o.order.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
                <p className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-lg font-semibold">{o.where || "หน้าร้าน"}</span>
                  <span className="text-sm tabular-nums text-stone-600">#{orderRef(o.order.id)} · {time(o.order.client_created_at)} น.</span>
                </p>
                <ul className="space-y-1 text-lg">
                  {o.items.map((i) => (
                    <li key={i.id}>
                      <span className="font-semibold tabular-nums">{i.qty}×</span> {i.name}
                      {i.note && <span className="block pl-7 text-base text-amber-800">* {i.note}</span>}
                    </li>
                  ))}
                </ul>
                {o.order.note && <p className="text-amber-800">หมายเหตุ: {o.order.note}</p>}
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => void handOver(o)}>ครัวได้รับแล้ว</Button>
                  <Button variant="secondary" onClick={() => void onPrint(o).catch(() => toast.error("พิมพ์ไม่สำเร็จ", "บอกครัวเองได้จากหน้านี้"))}>พิมพ์ใบครัว</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
    </>
  );
}
