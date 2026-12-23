import { Suspense } from "react";
import type { Metadata } from "next";
import { todayIn } from "@rm/platform/staff-transfers";
import { PageHeader, Skeleton } from "@/components/ui";
import { getReachableTenants, requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { LoadFailed } from "@/modules/dashboards/ui/load-failed";
import { HistoryList } from "@/modules/history/history-list";
import { filterParams } from "@/modules/history/constants";
import { parseFilter } from "@/modules/history/schema";
import { getHistoryPage, getHistorySummary } from "@/modules/history/server/history-service";
import { NotInPlan } from "@/modules/plans/server/not-in-plan";
import { planHas } from "@/modules/plans/server/plan-service";
import { HistoryFilters } from "@/modules/history/ui/history-filters";
import { HistorySummary } from "@/modules/history/ui/history-summary";

export const metadata: Metadata = { title: "ประวัติการแก้ไข" };

type Props = PageProps<"/t/[tenantId]/history">;

export default function HistoryPage(props: Props) {
  return (
    <>
      <PageHeader title="ประวัติการแก้ไข" description="ใครยกเลิกหรือแก้บิล รายการอาหาร การรับเงิน ราคา และสิทธิ์พนักงาน เมื่อไร พร้อมค่าก่อนและหลังแก้" />
      <Suspense fallback={<div className="space-y-4"><Skeleton className="h-28" /><Skeleton className="h-24" /><Skeleton className="h-96" /></div>}>
        <History {...props} />
      </Suspense>
    </>
  );
}

async function History({ params, searchParams }: Props) {
  const { tenantId } = await params;
  await requirePermission("audit.read", { tenantId });
  const db = await createClient();
  if (!(await planHas(db, tenantId, "history"))) {
    return <NotInPlan tenantId={tenantId} what="ประวัติการแก้ไข" still="ระบบยังบันทึกไว้ตามปกติ เปลี่ยนแพ็กเกจแล้วดูย้อนหลังได้" />;
  }
  const today = todayIn();
  const filter = parseFilter(await searchParams, today);
  const [tenants, data] = await Promise.all([
    getReachableTenants(),
    Promise.all([getHistoryPage(db, tenantId, filter), getHistorySummary(db, tenantId, filter)]).catch((err: unknown) => {
      console.error("history: load failed", err instanceof Error ? err.message : err);
      return null;
    }),
  ]);
  if (!data) return <LoadFailed what="ประวัติการแก้ไข" />;
  const [first, summary] = data;
  const key = filterParams(filter).toString(); // a new filter starts the form and the list afresh
  return (
    <div className="space-y-8">
      <HistoryFilters key={`filters-${key}`} action={`/t/${tenantId}/history`} filter={filter} today={today}
        branches={tenants.find((t) => t.id === tenantId)?.branches ?? []} people={summary.people} />
      <HistorySummary summary={summary} />
      <HistoryList key={key} tenantId={tenantId} filter={filter} first={first} />
    </div>
  );
}
