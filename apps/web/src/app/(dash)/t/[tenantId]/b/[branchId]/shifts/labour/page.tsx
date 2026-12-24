import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { daysBetween, todayIn } from "@rm/platform/staff-transfers";
import { PageHeader, Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { LabourScreen } from "@/modules/shifts/labour-screen";
import { DaysQuery } from "@/modules/shifts/schema";
import { branchLabour } from "@/modules/shifts/server/shift-service";
import { ShiftSections } from "@/modules/shifts/shift-sections";

export const metadata: Metadata = { title: "ค่าแรง" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/shifts/labour">;

export default function LabourPage({ params, searchParams }: Props) {
  return (
    <>
      <PageHeader title="กะและค่าแรง" description="ค่าแรงเป็นกี่เปอร์เซ็นต์ของยอดขาย ต่อวันและต่อคน" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <LabourReport params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function LabourReport({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { tenantId, branchId } = await params;
  await requirePermission("shift.manage", { tenantId, branchId });
  await connection();
  const today = todayIn();
  const asked = DaysQuery.safeParse(await searchParams);
  const length = asked.success ? daysBetween(asked.data.from, asked.data.to) + 1 : 0;
  const query = asked.success && length >= 1 && length <= 92 ? asked.data : { from: `${today.slice(0, 7)}-01`, to: today };
  const db = await createClient();
  const [{ data: branch }, labour] = await Promise.all([
    db.from("branches").select("code").eq("id", branchId).eq("tenant_id", tenantId).maybeSingle(),
    branchLabour(db, branchId, query),
  ]);
  if (!branch) notFound();
  return (
    <>
      <ShiftSections base={`/t/${tenantId}/b/${branchId}/shifts`} at="labour" />
      <LabourScreen key={`${query.from}:${query.to}`} branchId={branchId} branchCode={branch.code} today={today} query={query} labour={labour} />
    </>
  );
}
