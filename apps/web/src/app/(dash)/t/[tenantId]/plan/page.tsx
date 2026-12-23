import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { toBaht } from "@rm/restaurant";
import { Badge, Icon, PageHeader, Panel, Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { num } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { publicPlans } from "@/modules/leads/server/leads-service";
import { getSubscription } from "@/modules/subscription/server/subscription-service";
import { AutoRenewSwitch } from "@/modules/subscription/ui/auto-renew-switch";
import { PaymentHistory } from "@/modules/subscription/ui/payment-history";
import { trialDaysLeft, trialStatus } from "@/modules/signup/server/signup-service";

export const metadata: Metadata = { title: "แพ็กเกจ" };

type Props = PageProps<"/t/[tenantId]/plan">;

const dateTh = (iso: string) =>
  new Intl.DateTimeFormat("th-TH", { dateStyle: "long", timeZone: "Asia/Bangkok" }).format(new Date(iso));
const price = (satang: number) => `฿${num(toBaht(satang))}`;

export default function PlanPage({ params }: Props) {
  return (
    <>
      <PageHeader title="แพ็กเกจ" description="แพ็กเกจที่ร้านใช้อยู่ และราคาแต่ละแพ็กเกจ" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Plan params={params} />
      </Suspense>
    </>
  );
}

async function Plan({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("tenant.update", { tenantId });
  const db = await createClient();
  const [trial, plans, sub] = await Promise.all([trialStatus(db, tenantId), publicPlans(), getSubscription(db, tenantId)]);
  if (!trial) notFound();
  const onTrial = trial.status === "trial" && trial.trialEndsAt;
  const left = trialDaysLeft(trial.trialEndsAt);

  return (
    <div className="space-y-6">
      <Panel title="ตอนนี้">
        <dl className="grid gap-4 p-5 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-stone-500">แพ็กเกจ</dt>
            <dd className="mt-1 font-medium text-stone-900">{trial.planName ?? "ยังไม่ได้เลือก"}</dd>
          </div>
          <div>
            <dt className="text-sm text-stone-500">จำนวนสาขาสูงสุด</dt>
            <dd className="mt-1 font-medium text-stone-900">{trial.branchQuota ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-sm text-stone-500">สถานะ</dt>
            <dd className="mt-1 flex items-center gap-2 font-medium text-stone-900">
              {onTrial ? (
                <>
                  <Badge tone={left === 0 ? "danger" : "warn"}>ทดลองใช้</Badge>
                  {left === 0 ? "ครบกำหนดแล้ว ดูข้อมูลได้ แต่เปิดบิลใหม่ไม่ได้" : `ถึง ${dateTh(trial.trialEndsAt!)} (อีก ${left} วัน)`}
                </>
              ) : trial.status === "active" ? (
                <>
                  <Badge tone="success">ใช้งานอยู่</Badge>
                  {sub.paidUntil && `จ่ายแล้วถึง ${dateTh(sub.paidUntil)}`}
                </>
              ) : (
                <Badge>{trial.status === "trial" ? "ทดลองใช้" : "ระงับ"}</Badge>
              )}
            </dd>
          </div>
        </dl>
        {sub.card && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 px-5 pt-4 text-sm text-stone-700">
            <span>{sub.card.brand} ลงท้าย {sub.card.lastDigits}</span>
            <AutoRenewSwitch tenantId={tenantId} on={sub.card.autoRenew} />
          </div>
        )}
      </Panel>

      {!sub.payable && <div className="flex items-start gap-3 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">
        <Icon name="info" className="mt-0.5 text-stone-500" />
        <p>
          การชำระเงินออนไลน์ยังไม่เปิด ติดต่อทีมงานเพื่อชำระเงินหรือเปลี่ยนแพ็กเกจ เมื่อครบช่วงทดลองแล้วยังไม่ชำระ จะดูข้อมูลได้แต่เปิดบิลใหม่ไม่ได้
        </p>
      </div>}

      {plans && plans.length > 0 && (
        <Panel title="ราคาแต่ละแพ็กเกจ">
          <ul className="divide-y divide-stone-100">
            {plans.map((p) => (
              <li key={p.key} className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
                <div>
                  <p className="font-medium text-stone-900">
                    {p.name}
                    {p.name === trial.planName && <span className="ml-2 text-sm font-normal text-brand-700">แพ็กเกจของร้าน</span>}
                  </p>
                  <p className="text-sm text-stone-500">สูงสุด {num(p.branchQuota)} สาขา</p>
                </div>
                <p className="text-right text-sm text-stone-600">
                  <span className="text-base font-semibold text-stone-900 tabular-nums">{price(p.monthly)}</span> / เดือน
                  <span className="block">หรือ {price(p.yearly)} / ปี</span>
                </p>
                {sub.payable && (trial.status === "trial" || (trial.status === "active" && p.key === sub.planKey)) && (
                  // A full page load: the payment page has its own Content-Security-Policy.
                  <a href={`/t/${tenantId}/plan/pay?plan=${p.key}`}
                    className="inline-flex h-11 items-center rounded-lg bg-brand-700 px-4 text-[0.95rem] font-medium text-white shadow-card hover:bg-brand-800">
                    {sub.paidUntil ? "จ่ายเดือนถัดไป" : "ชำระรายเดือน"}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {(sub.payable || sub.payments.length > 0) && <PaymentHistory payments={sub.payments} />}
    </div>
  );
}
