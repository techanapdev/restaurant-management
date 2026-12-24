import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { can } from "@rm/platform/rbac";
import { todayIn } from "@rm/platform/staff-transfers";
import { LinkButton, PageHeader, Panel, Skeleton } from "@/components/ui";
import { getAccess, requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { DeliveryAppsForm } from "@/modules/delivery-apps/apps-form";
import { DeliveryReportPanel } from "@/modules/delivery-apps/report-panel";
import { getDeliveryRates, getDeliveryReport } from "@/modules/delivery-apps/server/delivery-service";
import { NotInPlan } from "@/modules/plans/server/not-in-plan";
import { planHas } from "@/modules/plans/server/plan-service";

export const metadata: Metadata = { title: "แอปเดลิเวอรี" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/delivery">;

export default function DeliveryPage({ params }: Props) {
  return (
    <>
      <PageHeader title="แอปเดลิเวอรี" description="ออร์เดอร์จาก LINE MAN, GrabFood และแอปอื่นที่พนักงานคีย์เข้า POS" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Delivery params={params} />
      </Suspense>
    </>
  );
}

async function Delivery({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("report.read", { tenantId, branchId });
  if (!(await planHas(tenantId, "delivery_apps"))) {
    return <NotInPlan tenantId={tenantId} what="ออร์เดอร์จากแอปเดลิเวอรี" still="ขายแบบเดลิเวอรีใน POS ได้ตามเดิม แต่ไม่แยกว่ามาจากแอปไหน" />;
  }
  await connection();
  const today = todayIn();
  const query = { from: `${today.slice(0, 7)}-01`, to: today };
  const db = await createClient();
  const [rates, rows, { scopes }] = await Promise.all([getDeliveryRates(db, branchId), getDeliveryReport(db, branchId, query), getAccess()]);
  return (
    <div className="space-y-6">
      <DeliveryReportPanel branchId={branchId} today={today} initial={{ query, rows }} />
      <Panel title="ตรวจยอดโอนจากแอป" description="นำเข้ารายงานที่โหลดจากแอป แล้วดูว่าออร์เดอร์ไหนขาด ยอดไหนไม่ตรง และแอปหัก GP เกินไหม">
        <LinkButton href={`/t/${tenantId}/b/${branchId}/delivery/payouts`}>ตรวจยอดโอน</LinkButton>
      </Panel>
      {can(scopes, "branch.settings", { tenantId, branchId }) && <DeliveryAppsForm branchId={branchId} rates={rates} />}
    </div>
  );
}
