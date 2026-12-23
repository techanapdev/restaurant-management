import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { CustomerView } from "@/modules/customer-view/server/customer-view";

export const metadata: Metadata = { title: "มุมมองลูกค้า" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/customer-view">;

export default function CustomerViewPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-[70vh]" />}>
      <View params={params} />
    </Suspense>
  );
}

async function View({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("branch.settings", { tenantId, branchId });
  return <CustomerView tenantId={tenantId} branchId={branchId} />;
}
