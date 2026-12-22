import { Suspense } from "react";
import type { Metadata } from "next";
import { can } from "@rm/platform/rbac";
import { Skeleton } from "@/components/ui";
import { getAccess, requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { PayoutScreen } from "@/modules/shop/payout-screen";
import { getReadiness, listBranchPayouts } from "@/modules/shop/server/shop-service";

export const metadata: Metadata = { title: "บัญชีรับเงินและการเปิดร้าน" };

type Props = PageProps<"/t/[tenantId]/payout">;

export default function PayoutPage({ params }: Props) {
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">บัญชีรับเงินและการเปิดร้าน</h1>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Payout params={params} />
      </Suspense>
    </>
  );
}

async function Payout({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("tenant.read", { tenantId });
  const db = await createClient();
  const [readiness, branches, { scopes }] = await Promise.all([getReadiness(db, tenantId), listBranchPayouts(db, tenantId), getAccess()]);
  return (
    <PayoutScreen tenantId={tenantId} readiness={readiness} branches={branches}
      canEditBeforeOpen={can(scopes, "branch.manage", { tenantId })} />
  );
}
