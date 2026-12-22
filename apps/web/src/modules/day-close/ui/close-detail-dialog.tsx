"use client";
import { Button, Dialog, Icon } from "@/components/ui";
import { thb, time } from "@/lib/format";
import type { DayClose } from "../schema";
import { DaySummary } from "./day-summary";
import { businessDate, DifferenceBadge } from "./close-history";

const NOTE_KEYS = ["1000", "500", "100", "50", "20"] as const;

function countText(d: Record<string, number> | null): string | null {
  if (!d) return null;
  const parts = NOTE_KEYS.filter((k) => d[k]).map((k) => `฿${Number(k).toLocaleString("th-TH")}×${d[k]}`);
  if (d.coins) parts.push(`เหรียญ ${thb(d.coins)}`);
  return parts.length ? parts.join(" · ") : null;
}

/** One past close: totals, each drawer with its count and movements, and printing. */
export function CloseDetailDialog({ close, busy, onPrint, onClose }: {
  close: DayClose | null;
  busy: boolean;
  onPrint: (c: DayClose) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={close !== null} size="lg" onClose={onClose}
      title={close ? `ปิดรอบ ${businessDate(close.businessDate)}` : ""}
      description={close ? `ปิดเมื่อ ${time(close.closedAt)} น.${close.closedBy ? ` โดย ${close.closedBy}` : ""}` : undefined}
      footer={close && (
        <>
          <Button variant="ghost" onClick={onClose}>ปิด</Button>
          <Button loading={busy} onClick={() => onPrint(close)}><Icon name="printer" size={16} />พิมพ์ใบสรุป</Button>
        </>
      )}>
      {close && (
        <div className="grid gap-6 md:grid-cols-2">
          <section>
            <h3 className="mb-1 text-sm font-semibold text-stone-700">ยอดตามช่องทาง</h3>
            <DaySummary t={close} />
          </section>
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-stone-700">เงินสดในลิ้นชัก</h3>
              <DifferenceBadge value={close.cashDifference} />
            </div>
            {close.cashExpected !== null && (
              <dl className="divide-y divide-stone-100 text-sm">
                <div className="flex justify-between py-2"><dt className="text-stone-500">ควรมี</dt><dd className="tabular-nums">{thb(close.cashExpected)}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-stone-500">นับได้</dt><dd className="tabular-nums">{thb(close.cashCounted ?? 0)}</dd></div>
              </dl>
            )}
            {close.drawers.map((d, i) => (
              <div key={d.id} className="rounded-lg border border-stone-200 p-3 text-sm">
                <p className="font-medium text-stone-800">
                  ลิ้นชัก{close.drawers.length > 1 ? ` ${i + 1}` : ""} · {time(d.openedAt)}–{time(d.closedAt)} น.
                </p>
                <p className="mt-1 text-stone-500">
                  ตั้งต้น {thb(d.openingFloat)} · ควรมี {thb(d.expectedCash)} · นับได้ {thb(d.countedCash)}
                </p>
                {countText(d.denominations) && <p className="mt-1 text-xs text-stone-500">{countText(d.denominations)}</p>}
                {d.movements.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs">
                    {d.movements.map((m) => (
                      <li key={m.id} className="flex justify-between gap-2">
                        <span className="truncate text-stone-600">{m.kind === "pay_in" ? "นำเข้า" : "นำออก"}: {m.reason}</span>
                        <span className="tabular-nums">{m.kind === "pay_in" ? "+" : "−"}{thb(m.amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {d.note && <p className="mt-2 text-xs text-stone-600">หมายเหตุ: {d.note}</p>}
              </div>
            ))}
            {close.cashExpected === null && <p className="text-sm text-stone-500">วันนี้ไม่ได้เปิดลิ้นชัก</p>}
            {close.note && <p className="text-sm text-stone-600">หมายเหตุ: {close.note}</p>}
          </section>
        </div>
      )}
    </Dialog>
  );
}
