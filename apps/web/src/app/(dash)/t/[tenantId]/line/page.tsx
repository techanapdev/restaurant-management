import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader, Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { LoadFailed } from "@/modules/dashboards/ui/load-failed";
import { getLineSettings } from "@/modules/line/server/settings-service";
import { LineSettingsScreen } from "@/modules/line/settings-screen";

export const metadata: Metadata = { title: "เชื่อม LINE" };

type Props = PageProps<"/t/[tenantId]/line">;

export default function LinePage({ params }: Props) {
  return (
    <>
      <PageHeader title="เชื่อม LINE" description="สมาชิกใช้แต้มและคูปองใน LINE ชวนเพื่อน และรับคูปองจากร้าน" />
      <Suspense fallback={<div className="space-y-6"><Skeleton className="h-36" /><Skeleton className="h-72" /><Skeleton className="h-52" /></div>}>
        <LineSettings params={params} />
      </Suspense>
    </>
  );
}

async function LineSettings({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("tenant.update", { tenantId });
  const settings = await getLineSettings(await createClient(), tenantId).catch((err: unknown) => {
    console.error("line settings: load failed", err instanceof Error ? err.message : err);
    return null;
  });
  return settings ? <LineSettingsScreen tenantId={tenantId} settings={settings} /> : <LoadFailed what="การเชื่อม LINE" />;
}
