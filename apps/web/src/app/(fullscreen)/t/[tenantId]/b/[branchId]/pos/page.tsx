import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { PosScreen } from "@/modules/pos/pos-screen";

export const metadata: Metadata = { title: "POS" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/pos">;

export default function PosPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="m-6 h-[70vh]" />}>
      <Pos params={params} />
    </Suspense>
  );
}

async function Pos({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("order.write", { tenantId, branchId });
  return <PosScreen branchId={branchId} />;
}
