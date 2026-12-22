import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { PrintersScreen } from "@/modules/printing/printers-screen";
import { getBranchPrinting } from "@/modules/printing/server/printing-service";

export const metadata: Metadata = { title: "เครื่องพิมพ์" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/printers">;

export default function PrintersPage({ params }: Props) {
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">เครื่องพิมพ์</h1>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Printers params={params} />
      </Suspense>
    </>
  );
}

async function Printers({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("branch.settings", { tenantId, branchId });
  return <PrintersScreen branchId={branchId} initial={await getBranchPrinting(await createClient(), branchId)} />;
}
