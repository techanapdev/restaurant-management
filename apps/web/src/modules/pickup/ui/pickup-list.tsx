import { orderRef } from "@rm/restaurant";
import { EmptyState } from "@/components/ui";
import { minutesSince } from "@/lib/format";
import { PickupActions } from "../pickup-actions";
import type { PickupState, PickupTicket } from "../schema";

const GROUPS: Array<{ state: PickupState; title: string }> = [
  { state: "called", title: "เรียกแล้ว รอลูกค้ารับ" },
  { state: "preparing", title: "กำลังทำ" },
  { state: "collected", title: "รับแล้วล่าสุด" },
];

const waited = (t: PickupTicket, now: number) =>
  t.state === "called" ? `เรียกเมื่อ ${minutesSince(t.calledAt ?? t.createdAt, now)} นาทีที่แล้ว` : t.state === "preparing" ? `สั่งเมื่อ ${minutesSince(t.createdAt, now)} นาทีที่แล้ว` : "กดผิดเรียกใหม่ได้";

export function PickupList({ tickets, now, onDone }: { tickets: PickupTicket[]; now: number; onDone: () => void }) {
  if (tickets.length === 0) return <EmptyState icon="bell" title="ยังไม่มีคิว">ออร์เดอร์ที่สั่งหน้าเคาน์เตอร์จะได้เลขคิวและขึ้นที่นี่</EmptyState>;
  return (
    <div className="space-y-5">
      {GROUPS.map(({ state, title }) => {
        const group = tickets.filter((t) => t.state === state);
        return group.length > 0 && (
          <section key={state}>
            <h3 className="text-sm font-medium text-stone-600">{title}</h3>
            <ul className="divide-y divide-stone-100">
              {group.map((t) => (
                <li key={t.orderId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <span className="text-2xl font-semibold tabular-nums">{t.number}</span>
                  <span className="min-w-0 flex-1 text-sm text-stone-600">#{orderRef(t.orderId)} · {waited(t, now)}</span>
                  <PickupActions orderId={t.orderId} called={state === "called"} onDone={onDone} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
