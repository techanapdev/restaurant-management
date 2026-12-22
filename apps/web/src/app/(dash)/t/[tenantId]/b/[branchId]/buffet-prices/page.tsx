import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton, PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { BranchBuffetPricesScreen } from "@/modules/buffet/branch-buffet-prices-screen";
import { getBuffetAdmin } from "@/modules/buffet/server/buffet-service";

export const metadata: Metadata = { title: "ราคาบุฟเฟต์สาขา" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/buffet-prices">;

export default function BranchBuffetPricesPage({ params }: Props) {
  return (
    <>
      <PageHeader title="ราคาบุฟเฟต์ของสาขา" description="เว้นว่างไว้ = ใช้ราคาแบรนด์ ราคาใหม่ใช้กับโต๊ะที่เปิดหลังบันทึก" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Prices params={params} />
      </Suspense>
    </>
  );
}

async function Prices({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("branch.settings", { tenantId, branchId });
  const data = await getBuffetAdmin(await createClient(), tenantId, branchId);
  return <BranchBuffetPricesScreen branchId={branchId} data={data} />;
}
