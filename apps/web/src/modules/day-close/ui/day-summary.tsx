import { num, thb } from "@/lib/format";
import { METHOD_LABELS, METHOD_ORDER } from "../lib/z-report";
import type { ByMethod } from "../schema";

/** Money taken by payment method, then bills, discounts and voids. */
export function DaySummary({ t }: {
  t: { byMethod: ByMethod; paymentsTotal: number; billsCount: number; discountsTotal: number; voidsCount: number; voidsTotal: number; creditNotesCount: number; creditNotesTotal: number };
}) {
  return (
    <dl className="divide-y divide-stone-100 text-sm">
      {METHOD_ORDER.filter((m) => m !== "other" || Number(t.byMethod.other) > 0).map((m) => (
        <div key={m} className="flex items-center justify-between py-2">
          <dt className="text-stone-500">{METHOD_LABELS[m]}</dt>
          <dd className="tabular-nums">{thb(t.byMethod[m] ?? 0)}</dd>
        </div>
      ))}
      <div className="flex items-center justify-between py-2.5">
        <dt className="font-medium text-stone-800">รวมรับเงิน</dt>
        <dd className="font-semibold tabular-nums">{thb(t.paymentsTotal)}</dd>
      </div>
      {t.creditNotesCount > 0 && (
        <div className="flex items-center justify-between gap-3 py-2">
          <dt className="text-stone-500">คืนเงินตามใบลดหนี้ {num(t.creditNotesCount)} ใบ (หักจากยอดข้างบนแล้ว)</dt>
          <dd className="tabular-nums">−{thb(t.creditNotesTotal)}</dd>
        </div>
      )}
      <div className="flex items-center justify-between py-2">
        <dt className="text-stone-500">บิลที่ชำระแล้ว</dt>
        <dd className="tabular-nums">{num(t.billsCount)} บิล</dd>
      </div>
      <div className="flex items-center justify-between py-2">
        <dt className="text-stone-500">ส่วนลด</dt>
        <dd className="tabular-nums">{thb(t.discountsTotal)}</dd>
      </div>
      <div className="flex items-center justify-between py-2">
        <dt className="text-stone-500">ยกเลิก {num(t.voidsCount)} รายการ</dt>
        <dd className="tabular-nums">{thb(t.voidsTotal)}</dd>
      </div>
    </dl>
  );
}
