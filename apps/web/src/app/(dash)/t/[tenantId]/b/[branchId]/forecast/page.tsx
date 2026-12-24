import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { addDays, daysBetween, todayIn } from "@rm/platform/staff-transfers";
import { PageHeader, Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { DAYS_AHEAD } from "@/modules/forecast/constants";
import { ForecastScreen } from "@/modules/forecast/forecast-screen";
import { DayQuery } from "@/modules/forecast/schema";
import { branchForecast } from "@/modules/forecast/server/forecast-service";

export const metadata: Metadata = { title: "เตรียมของ" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/forecast">;

export default function ForecastPage({ params, searchParams }: Props) {
  return (
    <>
      <PageHeader title="เตรียมของ" description="คาดยอดขายและจำนวนจานจากวันที่ผ่านมาของสาขานี้" />
      <Suspense fallback={<div className="space-y-6"><Skeleton className="h-52" /><Skeleton className="h-96" /></div>}>
        <Day params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Day({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { tenantId, branchId } = await params;
  await requirePermission("report.read", { tenantId, branchId });
  await connection();
  const today = todayIn();
  const asked = DayQuery.safeParse(await searchParams);
  const ahead = asked.success ? daysBetween(today, asked.data.day) : -1;
  const day = asked.success && ahead >= 0 && ahead <= DAYS_AHEAD ? asked.data.day : addDays(today, 1);
  const db = await createClient();
  const [{ data: branch }, forecast] = await Promise.all([
    db.from("branches").select("name, code").eq("id", branchId).eq("tenant_id", tenantId).maybeSingle(),
    branchForecast(db, branchId, day, today),
  ]);
  if (!branch) notFound();
  return <ForecastScreen key={day} branch={branch} today={today} data={forecast} stockHref={`/t/${tenantId}/b/${branchId}/stock`} />;
}
