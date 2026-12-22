import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePermission } from "@/lib/dal";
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
  const station = typeof sp.station === "string" ? sp.station.slice(0, 40) : undefined;
  return <KitchenScreen branchId={branchId} initialStation={station} />;
}
