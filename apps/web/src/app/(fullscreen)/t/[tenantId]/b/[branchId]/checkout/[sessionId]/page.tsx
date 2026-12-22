import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { Id } from "@/lib/schemas";
import { CheckoutScreen } from "@/modules/checkout/checkout-screen";

export const metadata: Metadata = { title: "เช็กบิล" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/checkout/[sessionId]">;

export default function CheckoutPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="m-6 h-[70vh]" />}>
      <Checkout params={params} />
    </Suspense>
  );
}

async function Checkout({ params }: { params: Props["params"] }) {
  const { tenantId, branchId, sessionId } = await params;
  if (!Id.safeParse(sessionId).success) notFound();
  await requirePermission("bill.settle", { tenantId, branchId });
  return <CheckoutScreen tenantId={tenantId} branchId={branchId} sessionId={sessionId} />;
}
