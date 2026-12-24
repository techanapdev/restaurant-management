import { thb, time } from "@/lib/format";
import { Badge } from "@/components/ui";
import type { QrOrderLine } from "../schema";

const STATUS: Record<QrOrderLine["status"], { label: string; tone: "neutral" | "info" | "warn" | "success" | "danger" }> = {
  waiting: { label: "รอพนักงานรับ", tone: "warn" },
  refused: { label: "ร้านไม่รับ", tone: "danger" },
  pending: { label: "รอครัวรับ", tone: "neutral" },
  sent: { label: "ส่งครัวแล้ว", tone: "neutral" },
  preparing: { label: "กำลังทำ", tone: "warn" },
  ready: { label: "กำลังมาเสิร์ฟ", tone: "info" },
  served: { label: "เสิร์ฟแล้ว", tone: "success" },
};

/** What the table has ordered so far, with kitchen progress. */
export function OrderStatusList({ lines }: { lines: QrOrderLine[] }) {
  if (lines.length === 0) return <p className="py-8 text-center opacity-60">ยังไม่มีรายการที่สั่ง</p>;
  // What staff have not taken is not on the bill.
  const total = lines.filter((l) => l.status !== "waiting" && l.status !== "refused").reduce((sum, l) => sum + (l.buffetIncluded ? 0 : l.qty * l.unitPrice), 0);
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-stone-200">
        {lines.map((l) => (
          <li key={l.id} className="flex items-center justify-between gap-3 py-2">
            <div>
              <div>{l.qty} × {l.name}</div>
              <div className="text-xs opacity-60">{time(l.orderedAt)}{l.reason && ` · ${l.reason}`}</div>
            </div>
            <Badge tone={STATUS[l.status].tone}>{STATUS[l.status].label}</Badge>
          </li>
        ))}
      </ul>
      <div className="flex justify-between font-semibold">
        <span>ยอดรวม (ยังไม่รวมค่าบริการ/VAT)</span>
        <span className="tabular-nums">{thb(total)}</span>
      </div>
    </div>
  );
}
