"use client";
import { useState } from "react";
import { Button, Dialog, ErrorNotice, Skeleton, Stepper } from "@/components/ui";
import { cn } from "@/lib/cn";
import { thb, time } from "@/lib/format";
import { useSessionOrders } from "../hooks/use-session-orders";
import type { FloorSession, SplitBody } from "../schema";

const toggle = (ids: string[], id: string) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

/** Part of the party goes its own way: which tables, how many guests, and which orders go along. */
export function SplitDialog({ session, tables, busy, onClose, onSplit }: {
  session: FloorSession;
  tables: Array<{ id: string; label: string }>;
  busy: boolean;
  onClose: () => void;
  onSplit: (body: SplitBody) => void;
}) {
  const { orders, error, reload } = useSessionOrders(session.id);
  const [tableIds, setTableIds] = useState<string[]>([]);
  const [orderIds, setOrderIds] = useState<string[]>([]);
  const [adults, setAdults] = useState(Math.min(1, session.guestsAdult));
  const [children, setChildren] = useState(0);

  const total = session.guestsAdult + session.guestsChild;
  const problem = tableIds.length === 0 ? "เลือกโต๊ะที่จะแยกออก"
    : tableIds.length === tables.length ? "ต้องเหลืออย่างน้อยหนึ่งโต๊ะไว้กับกลุ่มเดิม"
    : adults + children === 0 || adults + children >= total ? "ต้องมีลูกค้าอย่างน้อย 1 คนทั้งสองกลุ่ม"
    : null;
  const names = tables.filter((t) => tableIds.includes(t.id)).map((t) => t.label).join("+");

  return (
    <Dialog open title={`แยกโต๊ะ ${session.label}`} description="ส่วนที่เลือกจะเป็นกลุ่มใหม่ เช็กบิลแยกกัน" onClose={onClose}
      footer={
        <>
          <span className="mr-auto text-sm text-stone-600">{problem}</span>
          <Button disabled={!!problem || !orders} loading={busy} onClick={() => onSplit({ tableIds, orderIds, guestsAdult: adults, guestsChild: children })}>
            แยก {names || "โต๊ะ"} ออก
          </Button>
        </>
      }>
      <div className="space-y-5">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">โต๊ะที่แยกออก</legend>
          <div className="flex flex-wrap gap-2">
            {tables.map((t) => (
              <button key={t.id} type="button" aria-pressed={tableIds.includes(t.id)} onClick={() => setTableIds((ids) => toggle(ids, t.id))}
                className="h-11 min-w-14 rounded-lg border border-stone-300 px-3 font-medium aria-pressed:border-brand-700 aria-pressed:bg-brand-700 aria-pressed:text-white">{t.label}</button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">ลูกค้าที่ไปกับโต๊ะนี้ (จากทั้งหมด {total} คน)</legend>
          <div className="flex flex-wrap gap-6">
            <span className="flex items-center gap-3 text-sm">ผู้ใหญ่ <Stepper label="ผู้ใหญ่" value={adults} max={session.guestsAdult} onChange={setAdults} /></span>
            {session.guestsChild > 0 && <span className="flex items-center gap-3 text-sm">เด็ก <Stepper label="เด็ก" value={children} max={session.guestsChild} onChange={setChildren} /></span>}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">ออร์เดอร์ที่ย้ายไปด้วย</legend>
          {error ? <ErrorNotice message={error} onRetry={reload} />
            : !orders ? <Skeleton className="h-24" />
            : orders.length === 0 ? <p className="text-sm text-stone-500">ยังไม่มีออร์เดอร์</p>
            : (
              <ul className="divide-y divide-stone-200 border-y border-stone-200">
                {orders.map((o) => (
                  <li key={o.id}>
                    <label className={cn("flex cursor-pointer items-start gap-3 py-3", orderIds.includes(o.id) && "bg-brand-50")}>
                      <input type="checkbox" className="mt-0.5 size-5 accent-brand-700" checked={orderIds.includes(o.id)} onChange={() => setOrderIds((ids) => toggle(ids, o.id))} />
                      <span className="min-w-0 flex-1 text-sm">
                        <span className="text-stone-500">{time(o.createdAt)} น.</span>{" "}
                        {o.items.map((i) => `${i.name}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", ")}
                      </span>
                      <span className="text-sm tabular-nums">{thb(o.amount)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          <p className="mt-2 text-xs text-stone-500">ย้ายได้ทั้งออร์เดอร์ ถ้าต้องแบ่งรายการในออร์เดอร์เดียวกัน ใช้ “แยกบิล” ตอนเช็กบิล</p>
        </fieldset>
      </div>
    </Dialog>
  );
}
