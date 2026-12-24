import { Badge, Button, EmptyState, Switch } from "@/components/ui";
import { date, time } from "@/lib/format";
import { EVENT_LABELS } from "../constants";
import { deliveryNote } from "../lib/delivery-note";
import type { Delivery, Webhook } from "../schema";

const STATUS: Record<Delivery["status"], { label: string; tone: "success" | "info" | "danger" }> = {
  sent: { label: "ส่งแล้ว", tone: "success" }, queued: { label: "รอส่ง", tone: "info" }, sending: { label: "กำลังส่ง", tone: "info" }, failed: { label: "ไม่สำเร็จ", tone: "danger" },
};

interface Actions {
  busy: boolean;
  onActive: (w: Webhook, on: boolean) => void;
  onTest: (w: Webhook) => void;
  onResend: (d: Delivery) => void;
  onRemove: (w: Webhook) => void;
}

export function WebhookList({ webhooks, place, ...actions }: { webhooks: Webhook[]; place: (branchId: string | null) => string } & Actions) {
  if (webhooks.length === 0) return <EmptyState icon="external" title="ยังไม่มีปลายทาง">เพิ่มที่อยู่ของระบบที่อยากให้รู้ทันทีเมื่อมีบิลใหม่</EmptyState>;
  return (
    <ul className="divide-y divide-stone-200">
      {webhooks.map((w) => <Endpoint key={w.id} w={w} place={place(w.branchId)} {...actions} />)}
    </ul>
  );
}

function Endpoint({ w, place, busy, onActive, onTest, onResend, onRemove }: { w: Webhook; place: string } & Actions) {
  return (
    <li className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <p className="break-all font-medium text-stone-900">{w.url}</p>
          <p className="text-sm text-stone-600">{w.events.map((e) => EVENT_LABELS[e]).join(", ")} · {place}</p>
        </div>
        <Switch label={w.active ? "ส่งอยู่" : "หยุดส่ง"} checked={w.active} disabled={busy} onChange={(on) => onActive(w, on)} className="min-h-11" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={busy || !w.active} onClick={() => onTest(w)}>ส่งทดสอบ</Button>
        <Button variant="ghost" disabled={busy} onClick={() => onRemove(w)}>ลบ</Button>
      </div>
      {w.deliveries.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-stone-700">ส่งล่าสุด</h3>
          <ul className="mt-1 divide-y divide-stone-100">
            {w.deliveries.map((d) => (
              <li key={d.id} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-sm">
                <span className="w-40 shrink-0 tabular-nums text-stone-500">{date(d.createdAt)} {time(d.createdAt)}</span>
                <span className="text-stone-900">{EVENT_LABELS[d.event]}</span>
                <Badge tone={STATUS[d.status].tone}>{STATUS[d.status].label}</Badge>
                <span className="text-stone-500">{deliveryNote(d)}</span>
                {d.status === "failed" && <Button size="sm" variant="secondary" className="ml-auto pointer-coarse:min-h-11" disabled={busy || !w.active} onClick={() => onResend(d)}>ส่งใหม่</Button>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}
