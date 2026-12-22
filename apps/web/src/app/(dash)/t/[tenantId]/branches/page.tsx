import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { BranchesScreen, BranchesSkeleton } from "@/modules/branches/branches-screen";

export const metadata: Metadata = { title: "สาขา" };

type Props = PageProps<"/t/[tenantId]/branches">;

export default function BranchesPage({ params }: Props) {
  return (
    <>
      <PageHeader title="สาขา" description="เพิ่มสาขา แก้ชื่อ และปิดหรือเปิดใช้สาขา ตามจำนวนที่แพ็กเกจกำหนด" />
      <Suspense fallback={<BranchesSkeleton />}>
        <Branches params={params} />
      </Suspense>
    </>
  );
}

async function Branches({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  // Brand-wide only: `can` without a branch matches tenant-level scopes.
  await requirePermission("branch.manage", { tenantId });
  return <BranchesScreen tenantId={tenantId} />;
}
