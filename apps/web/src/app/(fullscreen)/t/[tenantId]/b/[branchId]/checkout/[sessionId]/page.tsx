import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { can } from "@rm/platform/rbac";
import { Skeleton } from "@/components/ui";
import { getAccess, requirePermission } from "@/lib/dal";
import { Id } from "@/lib/schemas";
import { CheckoutScreen } from "@/modules/checkout/checkout-screen";

export const metadata: Metadata = { title: "เช็กบิล" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/checkout/[sessionId]">;

export default function CheckoutPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Skeleton className="m-6 h-[70vh]" />}>
      <Checkout params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Checkout({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { tenantId, branchId, sessionId } = await params;
  // ?bill=1 (from the POS "send and pay"): bill the order straight away.
  const autoBill = (await searchParams).bill === "1";
  if (!Id.safeParse(sessionId).success) notFound();
  await requirePermission("bill.settle", { tenantId, branchId });
  const { scopes } = await getAccess();
  const canVoid = can(scopes, "order.void", { tenantId, branchId });
  return <CheckoutScreen tenantId={tenantId} branchId={branchId} sessionId={sessionId} autoBill={autoBill} canVoid={canVoid}
    seesDashboard={can(scopes, "report.read", { tenantId, branchId })} />;
}
