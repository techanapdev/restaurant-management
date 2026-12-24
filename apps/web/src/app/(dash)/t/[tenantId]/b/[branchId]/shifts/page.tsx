import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { mondayOf } from "@rm/restaurant";
import { todayIn } from "@rm/platform/staff-transfers";
import { PageHeader, Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { WeekQuery } from "@/modules/shifts/schema";
import { shiftWeek } from "@/modules/shifts/server/shift-service";
import { ShiftsScreen } from "@/modules/shifts/shifts-screen";
import { ShiftSections } from "@/modules/shifts/shift-sections";

export const metadata: Metadata = { title: "กะและค่าแรง" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/shifts">;

export default function ShiftsPage({ params, searchParams }: Props) {
  return (
    <>
      <PageHeader title="กะและค่าแรง" description="จัดกะเป็นสัปดาห์ พนักงานลงเวลาด้วย PIN ที่เครื่องของร้าน" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Week params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Week({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { tenantId, branchId } = await params;
  await requirePermission("shift.manage", { tenantId, branchId });
  await connection();
  const today = todayIn();
  const asked = WeekQuery.safeParse(await searchParams);
  const monday = mondayOf(asked.success ? asked.data.week : today);
  const week = await shiftWeek(await createClient(), branchId, monday);
  return (
    <>
      <ShiftSections base={`/t/${tenantId}/b/${branchId}/shifts`} at="plan" />
      <ShiftsScreen branchId={branchId} monday={monday} today={today} week={week} />
    </>
  );
}
