import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { FloorScreen } from "@/modules/floor/floor-screen";

export const metadata: Metadata = { title: "ผังโต๊ะ" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/floor">;

export default function FloorPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="m-6 h-[70vh]" />}>
      <Floor params={params} />
    </Suspense>
  );
}

async function Floor({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("table.read", { tenantId, branchId });
  return <FloorScreen tenantId={tenantId} branchId={branchId} />;
}
