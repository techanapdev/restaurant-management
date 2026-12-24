import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader, Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { getPickupSettings } from "@/modules/pickup/server/pickup-service";
import { PickupSettingsScreen } from "@/modules/pickup/settings-screen";

export const metadata: Metadata = { title: "เรียกคิวรับอาหาร" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/pickup">;

export default function PickupPage({ params }: Props) {
  return (
    <>
      <PageHeader title="เรียกคิวรับอาหาร" description="ให้เลขคิว แล้วเรียกลูกค้ามารับอาหารที่เคาน์เตอร์เมื่อพร้อม" />
      <Suspense fallback={<div className="max-w-3xl space-y-4"><Skeleton className="h-52" /><Skeleton className="h-60" /></div>}>
        <Settings params={params} />
      </Suspense>
    </>
  );
}

async function Settings({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("branch.settings", { tenantId, branchId });
  return <PickupSettingsScreen branchId={branchId} settings={await getPickupSettings(await createClient(), branchId)} />;
}
