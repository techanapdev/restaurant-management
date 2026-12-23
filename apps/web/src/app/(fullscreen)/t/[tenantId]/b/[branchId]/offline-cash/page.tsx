import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui";
import { getUser, requirePermission } from "@/lib/dal";
import { OfflineCashScreen } from "@/modules/offline-cash/offline-cash-screen";

export const metadata: Metadata = { title: "รับเงินสดออฟไลน์" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/offline-cash">;

/** Stored on the device by the service worker, so it opens without a connection. */
export default function OfflineCashPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="m-6 h-[70vh]" />}>
      <OfflineCash params={params} />
    </Suspense>
  );
}

async function OfflineCash({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("bill.settle", { tenantId, branchId });
  const user = await getUser();
  return <OfflineCashScreen tenantId={tenantId} branchId={branchId} userId={user.id} />;
}
