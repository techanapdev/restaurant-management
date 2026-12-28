import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { can } from "@rm/platform/rbac";
import { PageHeader, Skeleton } from "@/components/ui";
import { PageTour } from "@/components/tour/page-tour";
import { getAccess } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { DayCloseScreen } from "@/modules/day-close/day-close-screen";
import { getDayCloseHistory, getDayCloseStatus } from "@/modules/day-close/server/day-close-service";
import { StaffAlertsPanel } from "@/modules/staff-alerts/alerts-panel";
import { getBranchWatch } from "@/modules/staff-alerts/server/alert-service";

export const metadata: Metadata = { title: "ปิดรอบรายวัน" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/day-close">;

export default function DayClosePage({ params }: Props) {
  return (
    <>
      <PageHeader title="ปิดรอบรายวัน" description="เงินในลิ้นชัก ยอดรับเงินตามช่องทาง และสรุปปิดวัน" actions={<PageTour screen="day-close" />} />
      <Suspense fallback={<DayCloseSkeleton />}>
        <DayClose params={params} />
      </Suspense>
    </>
  );
}

function DayCloseSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    </div>
  );
}

async function DayClose({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  // Managers close the day; report readers may look. The database enforces both.
  const { scopes } = await getAccess();
  const where = { tenantId, branchId };
  const reads = can(scopes, "report.read", where);
  if (!can(scopes, "dayclose.perform", where) && !reads) notFound();
  const db = await createClient();
  const [status, history, watch] = await Promise.all([
    getDayCloseStatus(db, branchId), getDayCloseHistory(db, branchId), reads ? getBranchWatch(db, branchId) : null,
  ]);
  const canVoid = can(scopes, "order.void", where) && can(scopes, "bill.settle", where);
  const bills = can(scopes, "bill.read", where) ? { tenantId, canVoid } : null;
  const alerts = watch && <StaffAlertsPanel branchId={branchId} initial={watch} />;
  // A notification leads here: what still needs a look comes first.
  const first = watch?.alerts.some((a) => !a.checkedAt);
  return (
    <div className="space-y-6">
      {first && alerts}
      <DayCloseScreen branchId={branchId} initial={{ status, history }} bills={bills} />
      {!first && alerts}
    </div>
  );
}
