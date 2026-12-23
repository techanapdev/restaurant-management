import { Suspense } from "react";
import { can } from "@rm/platform/rbac";
import type { Metadata } from "next";
import { getAccess, requirePermission } from "@/lib/dal";
import { KitchenScreen } from "@/modules/kitchen/kitchen-screen";

export const metadata: Metadata = { title: "จอครัว" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/kitchen">;

export default function KitchenPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-stone-900" />}>
      <Kitchen params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Kitchen({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ tenantId, branchId }, sp] = await Promise.all([params, searchParams]);
  await requirePermission("kitchen.read", { tenantId, branchId });
  const { scopes } = await getAccess();
  const station = typeof sp.station === "string" ? sp.station.slice(0, 40) : undefined;
  return <KitchenScreen tenantId={tenantId} branchId={branchId} initialStation={station}
    seesDashboard={can(scopes, "report.read", { tenantId, branchId })} />;
}
