import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader, Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { SoldOutPanel } from "@/modules/sold-out/sold-out-panel";

export const metadata: Metadata = { title: "ของหมด" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/sold-out">;

export default function SoldOutPage({ params }: Props) {
  return (
    <>
      <PageHeader title="ของหมด" description="เมนูที่หมดของสาขานี้ พนักงานกดได้เองจาก POS และจอครัว" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <SoldOut params={params} />
      </Suspense>
    </>
  );
}

async function SoldOut({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("menu.override", { tenantId, branchId });
  return <SoldOutPanel branchId={branchId} />;
}
