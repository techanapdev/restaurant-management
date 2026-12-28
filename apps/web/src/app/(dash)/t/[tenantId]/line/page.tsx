import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { LoadFailed } from "@/modules/dashboards/ui/load-failed";
import { getLineSettings } from "@/modules/line/server/settings-service";
import { LineSettingsScreen } from "@/modules/line/settings-screen";
import { SetupCheckPanel } from "@/modules/line/setup-check-panel";
import { NotInPlan } from "@/modules/plans/server/not-in-plan";
import { planHas } from "@/modules/plans/server/plan-service";
import { ReportSettingsPanel } from "@/modules/line-reports/report-settings-panel";
import { getReportSettings } from "@/modules/line-reports/server/chat-service";

export const metadata: Metadata = { title: "เชื่อม LINE" };

type Props = PageProps<"/t/[tenantId]/line">;

export default function LinePage({ params }: Props) {
  return (
    <>
      <PageHeader title="เชื่อม LINE" description="สมาชิกใช้แต้มและคูปองใน LINE ชวนเพื่อน และรับคูปอง ส่วนทีมงานรับสรุปปิดยอด" />
      <Suspense fallback={<div className="space-y-6"><Skeleton className="h-36" /><Skeleton className="h-72" /><Skeleton className="h-52" /></div>}>
        <LineSettings params={params} />
      </Suspense>
    </>
  );
}

async function LineSettings({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("tenant.update", { tenantId });
  const db = await createClient();
  const settings = await Promise.all([getLineSettings(db, tenantId), getReportSettings(db, tenantId)]).catch((err: unknown) => {
    console.error("line settings: load failed", err instanceof Error ? err.message : err);
    return null;
  });
  if (!settings) return <LoadFailed what="การเชื่อม LINE" />;
  const [line, reports] = settings;
  return (
    <div className="space-y-6">
      {!(await planHas(tenantId, "line")) && (
        <NotInPlan tenantId={tenantId} what="การเชื่อม LINE" still="เชื่อมใหม่ไม่ได้ ถ้าเชื่อมไว้แล้วยังใช้ได้ต่อ" />
      )}
      <p className="text-sm text-stone-600">โลโก้และรูปปกของร้านย้ายไปที่ <Link href={`/t/${tenantId}/customer-view`} className="font-medium text-brand-700 underline underline-offset-2">มุมมองลูกค้า</Link></p>
      <SetupCheckPanel tenantId={tenantId} stamp={[line.channelId, line.liffId, line.tokenSetAt, reports.secretSetAt].join("|")} />
      <LineSettingsScreen tenantId={tenantId} settings={line} />
      <ReportSettingsPanel tenantId={tenantId} settings={reports} />
    </div>
  );
}
