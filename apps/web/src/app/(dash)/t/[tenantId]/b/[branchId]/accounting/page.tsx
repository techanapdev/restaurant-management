import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { todayIn } from "@rm/platform/staff-transfers";
import { PageHeader, Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { AccountingScreen } from "@/modules/accounting/accounting-screen";
import { getAccountingMonth } from "@/modules/accounting/server/accounting-service";
import { NotInPlan } from "@/modules/plans/server/not-in-plan";
import { planHas } from "@/modules/plans/server/plan-service";

export const metadata: Metadata = { title: "ไฟล์ส่งบัญชี" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/accounting">;

export default function AccountingPage({ params }: Props) {
  return (
    <>
      <PageHeader title="ไฟล์ส่งบัญชี" description="ยอดขาย VAT และช่องทางรับเงินทั้งเดือนของสาขานี้ สำหรับส่งให้คนทำบัญชี" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Accounting params={params} />
      </Suspense>
    </>
  );
}

async function Accounting({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("report.read", { tenantId, branchId });
  if (!(await planHas(tenantId, "accounting"))) return <NotInPlan tenantId={tenantId} what="ไฟล์ส่งบัญชี" still="ดูยอดขายและปิดรอบได้ตามเดิม" />;
  await connection();
  const month = todayIn().slice(0, 7);
  const db = await createClient();
  const [rows, branch] = await Promise.all([
    getAccountingMonth(db, branchId, month),
    db.from("branches").select("code").eq("id", branchId).maybeSingle(),
  ]);
  return <AccountingScreen branchId={branchId} branchCode={branch.data?.code ?? "branch"} thisMonth={month} initial={{ month, rows }} />;
}
