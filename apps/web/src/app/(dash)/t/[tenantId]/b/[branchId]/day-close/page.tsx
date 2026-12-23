import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { can } from "@rm/platform/rbac";
import { PageHeader, Skeleton } from "@/components/ui";
import { getAccess } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { DayCloseScreen } from "@/modules/day-close/day-close-screen";
import { getDayCloseHistory, getDayCloseStatus } from "@/modules/day-close/server/day-close-service";

export const metadata: Metadata = { title: "ปิดรอบรายวัน" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/day-close">;

export default function DayClosePage({ params }: Props) {
  return (
    <>
      <PageHeader title="ปิดรอบรายวัน" description="เงินในลิ้นชัก ยอดรับเงินตามช่องทาง และสรุปปิดวัน" />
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
  if (!can(scopes, "dayclose.perform", where) && !can(scopes, "report.read", where)) notFound();
  const db = await createClient();
  const [status, history] = await Promise.all([getDayCloseStatus(db, branchId), getDayCloseHistory(db, branchId)]);
  const canVoid = can(scopes, "order.void", where) && can(scopes, "bill.settle", where);
  const bills = can(scopes, "bill.read", where) ? { tenantId, canVoid } : null;
  return <DayCloseScreen branchId={branchId} initial={{ status, history }} bills={bills} />;
}
