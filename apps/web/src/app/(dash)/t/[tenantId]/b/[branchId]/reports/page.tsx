import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { todayIn } from "@rm/platform/staff-transfers";
import { PageHeader, Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { NotInPlan } from "@/modules/plans/server/not-in-plan";
import { planHas } from "@/modules/plans/server/plan-service";
import { OrderExportPanel } from "@/modules/reports/order-export-panel";
import { ProfitPanel } from "@/modules/reports/profit-panel";
import { getMenuProfit } from "@/modules/reports/server/report-service";

export const metadata: Metadata = { title: "รายงานเมนู" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/reports">;

export default function ReportsPage({ params }: Props) {
  return (
    <>
      <PageHeader title="รายงานเมนู" description="เมนูไหนทำกำไร และรายละเอียดออร์เดอร์ทั้งหมดเป็นไฟล์" />
      <Suspense fallback={<div className="space-y-6"><Skeleton className="h-96" /><Skeleton className="h-40" /></div>}>
        <Reports params={params} />
      </Suspense>
    </>
  );
}

async function Reports({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("report.read", { tenantId, branchId });
  await connection();
  const today = todayIn();
  const query = { from: `${today.slice(0, 7)}-01`, to: today };
  const db = await createClient();
  const [hasRecipes, { data: branch }] = await Promise.all([
    planHas(tenantId, "stock"), db.from("branches").select("code").eq("id", branchId).eq("tenant_id", tenantId).maybeSingle(),
  ]);
  if (!branch) notFound();
  return (
    <div className="space-y-6">
      {hasRecipes ? (
        <ProfitPanel branchId={branchId} branchCode={branch.code} today={today} initial={{ query, rows: await getMenuProfit(db, branchId, query) }} />
      ) : <NotInPlan tenantId={tenantId} what="กำไรต่อเมนู" still="กำไรต่อเมนูใช้ต้นทุนจากสูตรในฟีเจอร์สต็อก ส่วนไฟล์ออร์เดอร์ด้านล่างใช้ได้ทุกแพ็กเกจ" />}
      <OrderExportPanel branchId={branchId} branchCode={branch.code} today={today} initial={query} />
    </div>
  );
}
