import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { can } from "@rm/platform/rbac";
import { daysBetween, todayIn } from "@rm/platform/staff-transfers";
import { PageHeader, Skeleton } from "@/components/ui";
import { getAccess, requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { FeedbackReportScreen } from "@/modules/feedback/feedback-report-screen";
import { DaysQuery } from "@/modules/feedback/schema";
import { branchFeedback } from "@/modules/feedback/server/feedback-service";

export const metadata: Metadata = { title: "คะแนนจากลูกค้า" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/feedback">;

export default function FeedbackReportPage({ params, searchParams }: Props) {
  return (
    <>
      <PageHeader title="คะแนนจากลูกค้า" description="ลูกค้าให้คะแนนหลังมื้ออาหารจาก QR บนใบเสร็จ" />
      <Suspense fallback={<div className="space-y-6"><Skeleton className="h-32" /><Skeleton className="h-96" /></div>}>
        <Report params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Report({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { tenantId, branchId } = await params;
  await requirePermission("report.read", { tenantId, branchId });
  const { scopes } = await getAccess();
  await connection();
  const today = todayIn();
  const asked = DaysQuery.safeParse(await searchParams);
  const length = asked.success ? daysBetween(asked.data.from, asked.data.to) + 1 : 0;
  const query = asked.success && length >= 1 && length <= 92 ? asked.data : { from: `${today.slice(0, 7)}-01`, to: today };
  const report = await branchFeedback(await createClient(), branchId, query);
  return <FeedbackReportScreen key={`${query.from}:${query.to}`} branchId={branchId} today={today} query={query} report={report} canSet={can(scopes, "branch.settings", { tenantId, branchId })} />;
}
