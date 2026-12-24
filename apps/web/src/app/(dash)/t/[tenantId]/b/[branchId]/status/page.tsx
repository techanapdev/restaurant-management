import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader, Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { BranchStatusScreen } from "@/modules/status/branch-status-screen";

export const metadata: Metadata = { title: "สถานะระบบ" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/status">;

export default function BranchStatusPage({ params }: Props) {
  return (
    <>
      <PageHeader title="สถานะระบบ" description="อินเทอร์เน็ต เครื่องพิมพ์ และหน้าจอของสาขานี้ ตรวจใหม่เองตลอดที่เปิดหน้านี้" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Status params={params} />
      </Suspense>
    </>
  );
}

async function Status({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("branch.settings", { tenantId, branchId });
  return <BranchStatusScreen tenantId={tenantId} branchId={branchId} />;
}
