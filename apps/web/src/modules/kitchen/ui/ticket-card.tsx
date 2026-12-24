import { nextKitchenStatus, orderRef } from "@rm/restaurant";
import { Badge, Card } from "@/components/ui";
import { cn } from "@/lib/cn";
import { minutesSince } from "@/lib/format";
import type { KitchenTicket } from "../lib/group-tickets";
import type { KitchenItem } from "../schema";

const STATUS_LABEL: Record<KitchenItem["status"], string> = {
  pending: "ใหม่", sent: "ใหม่", preparing: "กำลังทำ", ready: "พร้อมเสิร์ฟ", served: "เสิร์ฟแล้ว", voided: "ยกเลิก",
};
const BUMP_LABEL = { preparing: "เริ่มทำ", ready: "เสร็จ", served: "เสิร์ฟแล้ว" } as const;

export interface TicketCardProps {
  ticket: KitchenTicket;
  now: number;
  onBump: (item: KitchenItem) => void;
  /** Buttons for calling a counter customer. */
  actions?: React.ReactNode;
}

export function TicketCard({ ticket, now, onBump, actions }: TicketCardProps) {
  const waited = minutesSince(ticket.since, now);
  const urgency = waited >= 20 ? "danger" : waited >= 10 ? "warn" : "ok";
  const place = ticket.channel === "takeaway" ? "กลับบ้าน" : "หน้าร้าน";
  return (
    <Card className={cn("flex flex-col overflow-hidden border-0")}>
      <header className={cn("flex items-center justify-between px-3 py-2 text-sm",
        urgency === "danger" ? "bg-red-700 text-white" : urgency === "warn" ? "bg-amber-200" : "bg-stone-200")}>
        <span className="font-semibold">
          {ticket.pickup ? <><span className="text-lg tabular-nums">คิว {ticket.pickup.number}</span> · {place}</> : ticket.table ?? place}
        </span>
        <span className="tabular-nums">#{orderRef(ticket.orderId)} · {waited} นาที</span>
      </header>
      <ul className="divide-y divide-stone-100">
        {ticket.items.map((item) => {
          const next = nextKitchenStatus(item.status);
          return (
            <li key={item.id} className="flex items-center gap-3 px-3 py-2">
              <span className="w-7 text-right text-lg font-semibold tabular-nums">{item.qty}×</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{item.name}</p>
                {item.note && <p className="text-sm text-amber-800">* {item.note}</p>}
              </div>
              <Badge tone={item.status === "ready" ? "success" : item.status === "preparing" ? "info" : "neutral"}>
                {STATUS_LABEL[item.status]}
              </Badge>
              {next && next !== "sent" && (
                <button type="button" onClick={() => onBump(item)}
                  className="min-h-9 rounded-md bg-stone-900 px-3 text-sm font-medium text-white hover:bg-stone-700 pointer-coarse:min-h-12 pointer-coarse:px-4">
                  {BUMP_LABEL[next as keyof typeof BUMP_LABEL]}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {ticket.note && <p className="border-t border-stone-100 px-3 py-2 text-sm text-amber-800">หมายเหตุ: {ticket.note}</p>}
      {actions}
    </Card>
  );
}
