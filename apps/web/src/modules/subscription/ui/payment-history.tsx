import { Badge, EmptyState, Panel } from "@/components/ui";
import { date, thb } from "@/lib/format";
import { VAT_INCLUDED } from "@/modules/plans/format";
import type { Subscription } from "../schema";

const STATE = {
  pending: ["warn", "รอชำระ"], successful: ["success", "ชำระแล้ว"], failed: ["danger", "ไม่สำเร็จ"], expired: ["neutral", "หมดอายุ"],
} as const;

export function PaymentHistory({ payments }: { payments: Subscription["payments"] }) {
  return (
    <Panel title="ประวัติการชำระ" description={payments.length > 0 ? `ยอด${VAT_INCLUDED}` : undefined}>
      {payments.length === 0 ? <EmptyState icon="receipt" title="ยังไม่มีการชำระ" /> : (
        <ul className="divide-y divide-stone-100">
          {payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <p className="font-medium text-stone-900">{p.planName} · {thb(p.amount)}</p>
                <p className="text-sm text-stone-500">
                  {date(p.createdAt)} · {p.method === "card" ? "บัตร" : "PromptPay"}{p.automatic && " (อัตโนมัติ)"}
                  {p.periodEnd && ` · ใช้ได้ถึง ${date(p.periodEnd)}`}
                </p>
              </div>
              <Badge tone={STATE[p.status][0]}>{STATE[p.status][1]}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
