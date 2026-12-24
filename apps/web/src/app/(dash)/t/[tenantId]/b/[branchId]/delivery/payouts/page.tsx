import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { can } from "@rm/platform/rbac";
import { todayIn } from "@rm/platform/staff-transfers";
import { PageHeader, Skeleton } from "@/components/ui";
import { getAccess, requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { PayoutsScreen } from "@/modules/delivery-apps/payouts-screen";
import { getDeliveryRates } from "@/modules/delivery-apps/server/delivery-service";
import { branchHasVat, getLastColumns, getPayouts } from "@/modules/delivery-apps/server/payout-service";
import { NotInPlan } from "@/modules/plans/server/not-in-plan";
import { planHas } from "@/modules/plans/server/plan-service";

export const metadata: Metadata = { title: "ตรวจยอดโอนจากแอป" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/delivery/payouts">;

export default function PayoutsPage({ params }: Props) {
  return (
    <>
      <PageHeader title="ตรวจยอดโอนจากแอป" description="เทียบรายงานของ LINE MAN, GrabFood และ ShopeeFood กับออร์เดอร์ที่คีย์ใน POS" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Payouts params={params} />
      </Suspense>
    </>
  );
}

async function Payouts({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("report.read", { tenantId, branchId });
  if (!(await planHas(tenantId, "delivery_apps"))) {
    return <NotInPlan tenantId={tenantId} what="การตรวจยอดโอนจากแอปเดลิเวอรี" still="ขายแบบเดลิเวอรีใน POS ได้ตามเดิม" />;
  }
  await connection();
  const today = todayIn();
  const query = { from: `${today.slice(0, 7)}-01`, to: today };
  const db = await createClient();
  const [rates, hasVat, lastColumns, data, branch, { scopes }] = await Promise.all([
    getDeliveryRates(db, branchId), branchHasVat(db, branchId), getLastColumns(db, branchId), getPayouts(db, branchId, query),
    db.from("branches").select("code").eq("id", branchId).maybeSingle(), getAccess(),
  ]);
  return (
    <PayoutsScreen branchId={branchId} branchCode={branch.data?.code ?? "branch"} today={today} hasVat={hasVat} rates={rates}
      lastColumns={lastColumns} canEdit={can(scopes, "dayclose.perform", { tenantId, branchId })} initial={{ query, data }} />
  );
}
