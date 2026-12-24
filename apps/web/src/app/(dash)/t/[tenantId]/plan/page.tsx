import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ADDONS } from "@rm/platform/billing";
import { Badge, PageHeader, Panel, Skeleton } from "@/components/ui";
import { isPartnerBilled, requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { shopContact } from "@/modules/contact/server/contact-service";
import { ContactPanel } from "@/modules/contact/ui/contact-panel";
import { num } from "@/lib/format";
import { bahtText, branchText, cycleOf, priceText, VAT_INCLUDED } from "@/modules/plans/format";
import { getShopTerms, planChoices } from "@/modules/plans/server/plan-service";
import { AddonList } from "@/modules/plans/ui/addon-list";
import { PlanChoices } from "@/modules/plans/ui/plan-choices";
import { TermChanges } from "@/modules/plans/ui/term-changes";
import { getSubscription } from "@/modules/subscription/server/subscription-service";
import { AutoRenewSwitch } from "@/modules/subscription/ui/auto-renew-switch";
import { PaymentHistory } from "@/modules/subscription/ui/payment-history";
import { trialDaysLeft, trialStatus } from "@/modules/signup/server/signup-service";

export const metadata: Metadata = { title: "แพ็กเกจ" };

type Props = PageProps<"/t/[tenantId]/plan">;

const dateTh = (iso: string) =>
  new Intl.DateTimeFormat("th-TH", { dateStyle: "long", timeZone: "Asia/Bangkok" }).format(new Date(iso));

export default function PlanPage({ params }: Props) {
  return (
    <Suspense fallback={<><PageHeader title="แพ็กเกจ" /><Skeleton className="h-96" /></>}>
      <Plan params={params} />
    </Suspense>
  );
}

async function Plan({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("tenant.update", { tenantId });
  const db = await createClient();
  if (await isPartnerBilled(tenantId)) {
    const contact = await shopContact(db, tenantId);
    return (
      <>
        <PageHeader title="ติดต่อพาร์ตเนอร์" />
        <ContactPanel tenantId={tenantId} contact={contact} title={`${contact.partnerName ?? "พาร์ตเนอร์"} เป็นผู้ดูแลร้านนี้`}>
          สอบถามเรื่องแพ็กเกจ ค่าบริการ หรือการตั้งค่าร้าน
        </ContactPanel>
      </>
    );
  }
  const [trial, terms, sub, contact] = await Promise.all([
    trialStatus(db, tenantId), getShopTerms(db, tenantId), getSubscription(db, tenantId), shopContact(db, tenantId),
  ]);
  if (!trial) notFound();
  const choices = await planChoices(terms);
  const onTrial = trial.status === "trial" && trial.trialEndsAt;
  const left = trialDaysLeft(trial.trialEndsAt);

  return (
    <div className="space-y-6">
      <PageHeader title="แพ็กเกจ" />
      <Panel title="ตอนนี้">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-sm text-stone-500">แพ็กเกจ</dt>
            <dd className="mt-1 font-medium text-stone-900">{terms.planName}</dd>
          </div>
          <div>
            <dt className="text-sm text-stone-500">จำนวนสาขา</dt>
            <dd className="mt-1 font-medium text-stone-900">เปิดอยู่ {num(terms.openBranches)} · {branchText(terms.now.branches)}</dd>
          </div>
          <div>
            <dt className="text-sm text-stone-500">ราคา{terms.special && "พิเศษของร้าน"}</dt>
            <dd className="mt-1 font-medium text-stone-900">{priceText(terms.now)}</dd>
            <dd className="mt-0.5 text-sm text-stone-600">{VAT_INCLUDED}</dd>
            {terms.next.perBranch && terms.due[terms.cycle] !== null && (
              <dd className="mt-0.5 text-sm text-stone-600">ครั้งถัดไป {bahtText(terms.due[terms.cycle]!)} / {cycleOf(terms.cycle).per}</dd>
            )}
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
        <div className="mt-4 empty:hidden"><TermChanges terms={terms} /></div>
        {sub.card && (
          <div className="flex flex-wrap items-center justify-between gap-3 mt-4 border-t border-stone-100 pt-4 text-sm text-stone-700">
            <span>{sub.card.brand} ลงท้าย {sub.card.lastDigits}</span>
            <AutoRenewSwitch tenantId={tenantId} cycle={terms.cycle} on={sub.card.autoRenew} />
          </div>
        )}
      </Panel>

      <ContactPanel tenantId={tenantId} contact={contact} title={sub.payable ? "อยากเปลี่ยนแพ็กเกจ หรือมีคำถาม" : "ชำระเงินหรือเปลี่ยนแพ็กเกจ"}>
        {sub.payable
          ? "ติดต่อทีมงาน เราเปลี่ยนแพ็กเกจให้"
          : "การชำระเงินออนไลน์ยังไม่เปิด ติดต่อทีมงานเพื่อชำระเงิน เมื่อครบช่วงทดลองแล้วยังไม่ชำระ จะดูข้อมูลได้แต่เปิดบิลใหม่ไม่ได้"}
      </ContactPanel>

      <PlanChoices tenantId={tenantId} choices={choices} openBranches={terms.openBranches} cycle={terms.cycle}
        pay={(c) => sub.payable && (trial.status === "trial" || (trial.status === "active" && c.own))} />
      {!ADDONS.every((a) => terms.next.features[a.key]) && (
        <Panel title="ส่วนเสริม" description={`ราคาต่อสาขา ${VAT_INCLUDED} เพิ่มจากราคาแพ็กเกจ จ่ายรายปีประหยัด 2 เดือน ติดต่อทีมงานเพื่อเปิดใช้`}>
          <AddonList has={terms.now.features} />
        </Panel>
      )}
      {(sub.payable || sub.payments.length > 0) && <PaymentHistory payments={sub.payments} />}
    </div>
  );
}
