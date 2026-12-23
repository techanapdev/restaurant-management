"use client";
import { useEffect, useState } from "react";
import { orderRef, type OrderChannel } from "@rm/restaurant";
import { Dialog, EmptyState, ErrorNotice, useConfirm } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import { fetchFloor } from "@/modules/floor/api-client";
import type { useOrderQueue } from "./hooks/use-order-queue";
import { useRejectedOrders } from "./hooks/use-rejected-orders";
import { RejectedOrderCard } from "./ui/rejected-order-card";

const WHERE: Record<OrderChannel, string> = { dine_in: "ทานที่ร้าน", takeaway: "กลับบ้าน", delivery: "เดลิเวอรี", qr: "QR", line: "LINE" };

/** Orders the server refused (a dish sold out, the table closed…): see why, fix and send again, or discard. */
export function RejectedOrders({ branchId, queue, soldOut, open, onClose }: {
  branchId: string;
  queue: ReturnType<typeof useOrderQueue>;
  soldOut: ReadonlySet<string>;
  open: boolean;
  onClose: () => void;
}) {
  const confirm = useConfirm();
  const { orders, load } = useRejectedOrders(queue);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useActionRunner(setError, () => void load());
  const tables = useTableLabels(branchId, open);

  const discard = async (id: string) => {
    const ok = await confirm({
      tone: "danger", title: `ทิ้งออร์เดอร์ #${orderRef(id)}?`, confirmLabel: "ทิ้งออร์เดอร์",
      description: "ออร์เดอร์นี้ไม่อยู่ในบิลและจอครัว ทิ้งแล้วเอากลับมาไม่ได้",
    });
    if (ok) await run(() => queue.discardRejected(id));
  };

  return (
    <Dialog open={open} size="lg" title="ออร์เดอร์ที่ส่งไม่สำเร็จ" description="ยังไม่อยู่ในบิลและจอครัว แก้แล้วส่งใหม่ได้" onClose={onClose}>
      {error && <ErrorNotice message={error} />}
      {orders.length === 0 ? (
        <EmptyState icon="check" title="ไม่มีออร์เดอร์ค้าง">ออร์เดอร์ที่ส่งใหม่ถึงครัวแล้ว หรือรอส่งเมื่อกลับมาออนไลน์</EmptyState>
      ) : (
        <div className="divide-y divide-stone-300">
          {orders.map((o) => {
            const { id, session_id, channel } = o.entry.order;
            const table = session_id ? tables.get(session_id) : undefined;
            return (
              // A new refusal of the same order starts from its new reason and items.
              <RejectedOrderCard key={`${id}:${o.rejectedAt}`} order={o} soldOut={soldOut} busy={busy}
                where={table ? `โต๊ะ ${table}` : session_id ? "โต๊ะที่ปิดหรือย้ายไปแล้ว" : WHERE[channel]}
                onResend={(fixed) => void run(() => queue.resend(fixed))} onDiscard={() => void discard(id)} />
            );
          })}
        </div>
      )}
    </Dialog>
  );
}

/** Orders keep only the party's id; the floor knows which table it sits at. */
function useTableLabels(branchId: string, open: boolean) {
  const [labels, setLabels] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    fetchFloor(branchId, ctrl.signal)
      .then((f) => setLabels(new Map(f.sessions.map((s) => [s.id, s.label]))))
      .catch(() => {}); // offline: the order still shows its number, time and dishes
    return () => ctrl.abort();
  }, [branchId, open]);
  return labels;
}
