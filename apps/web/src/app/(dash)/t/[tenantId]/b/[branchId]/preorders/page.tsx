import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader, Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { getSettings } from "@/modules/preorder/server/preorder-service";
import { PreorderSettingsScreen } from "@/modules/preorder/settings-screen";

export const metadata: Metadata = { title: "สั่งล่วงหน้า" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/preorders">;

export default function PreordersPage({ params }: Props) {
  return (
    <>
      <PageHeader title="สั่งล่วงหน้า" description="ลิงก์ของร้านเองให้ลูกค้าเลือกเมนูและเวลา แล้วมารับหรือให้ร้านไปส่ง ไม่มีค่าคอมมิชชัน" />
      <Suspense fallback={<div className="space-y-6"><Skeleton className="h-52" /><Skeleton className="h-96" /></div>}>
        <Settings params={params} />
      </Suspense>
    </>
  );
}

async function Settings({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("branch.settings", { tenantId, branchId });
  return <PreorderSettingsScreen branchId={branchId} settings={await getSettings(await createClient(), branchId)} />;
}
