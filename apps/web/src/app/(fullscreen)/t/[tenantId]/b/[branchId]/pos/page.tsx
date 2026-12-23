import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui";
import { can } from "@rm/platform/rbac";
import { getAccess, requirePermission } from "@/lib/dal";
import { PosScreen } from "@/modules/pos/pos-screen";
import { PosSearch } from "@/modules/pos/schema";

export const metadata: Metadata = { title: "POS" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/pos">;

export default function PosPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Skeleton className="m-6 h-[70vh]" />}>
      <Pos params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Pos({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { tenantId, branchId } = await params;
  await requirePermission("order.write", { tenantId, branchId });
  // ?session=&table= come from the floor plan. The label is display-only;
  // the server checks the session is open at this branch on every sync.
  const search = PosSearch.safeParse(await searchParams);
  const table = search.success && search.data.session ? { sessionId: search.data.session, label: search.data.table ?? "" } : null;
  const { scopes } = await getAccess();
  const canSettle = can(scopes, "bill.settle", { tenantId, branchId });
  return <PosScreen tenantId={tenantId} branchId={branchId} table={table} canSettle={canSettle}
    seesDashboard={can(scopes, "report.read", { tenantId, branchId })} />;
}
