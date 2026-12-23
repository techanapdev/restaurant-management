import { Suspense } from "react";
import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { ErrorNotice, PageHeader, Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { NotInPlan } from "@/modules/plans/server/not-in-plan";
import { planHas } from "@/modules/plans/server/plan-service";
import { ReservationsAdminScreen } from "@/modules/reservations/reservations-admin-screen";
import { getReservationsPage } from "@/modules/reservations/server/reservations-service";

export const metadata: Metadata = { title: "การจองโต๊ะ" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/reservations">;

export default function ReservationsPage({ params }: Props) {
  return (
    <>
      <PageHeader title="การจองโต๊ะ" description="ลิงก์ให้ลูกค้าจองเอง กติกาการจอง และรายการจองของสาขานี้ พนักงานดูและรับจองได้จากผังโต๊ะ" />
      <Suspense fallback={<div className="space-y-6"><Skeleton className="h-32" /><Skeleton className="h-96" /></div>}>
        <Reservations params={params} />
      </Suspense>
    </>
  );
}

async function Reservations({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("branch.settings", { tenantId, branchId });
  const db = await createClient();
  const data = await getReservationsPage(db, branchId).catch((err: unknown) => {
    unstable_rethrow(err);
    console.error("reservations page: load failed", err);
    return null;
  });
  if (!data) return <ErrorNotice message="โหลดข้อมูลการจองไม่สำเร็จ ลองโหลดหน้านี้ใหม่" />;
  return (
    <>
      {!(await planHas(db, tenantId, "online_booking")) && (
        <NotInPlan tenantId={tenantId} what="การจองโต๊ะออนไลน์" still="ลิงก์จองปิดอยู่ พนักงานรับจองทางโทรศัพท์ได้ตามปกติ" />
      )}
      <ReservationsAdminScreen branchId={branchId} data={data} />
    </>
  );
}
