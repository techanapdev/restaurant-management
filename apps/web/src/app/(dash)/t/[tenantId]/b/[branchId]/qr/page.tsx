import { Suspense } from "react";
import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { QrSettingsScreen, QrSettingsSkeleton } from "@/modules/table-qr/qr-settings-screen";
import type { BranchQr } from "@/modules/table-qr/schema";
import { getBranchQr } from "@/modules/table-qr/server/table-qr-service";

export const metadata: Metadata = { title: "QR สั่งอาหาร" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/qr">;

export default function QrSettingsPage({ params }: Props) {
  return (
    <>
      <PageHeader title="QR สั่งอาหาร" description="ลูกค้าสแกนเพื่อสั่งอาหารเองที่โต๊ะ เลือกแบบที่เหมาะกับสาขานี้" />
      <Suspense fallback={<QrSettingsSkeleton />}>
        <QrSettings params={params} />
      </Suspense>
    </>
  );
}

async function QrSettings({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("branch.settings", { tenantId, branchId });
  const at = `/t/${tenantId}/b/${branchId}`;
  let initial: BranchQr | null = null;
  try {
    initial = await getBranchQr(await createClient(), branchId);
  } catch (err) {
    unstable_rethrow(err);
    console.error("qr settings page: load failed", err);
    // The screen shows the error with a retry.
  }
  return <QrSettingsScreen branchId={branchId} printersHref={`${at}/printers`} floorHref={`${at}/floor/layout`} initial={initial} />;
}
