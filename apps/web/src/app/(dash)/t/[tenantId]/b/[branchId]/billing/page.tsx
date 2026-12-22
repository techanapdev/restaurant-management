import { Suspense } from "react";
import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { BillingScreen, BillingSkeleton } from "@/modules/branch-settings/billing-screen";
import type { BranchBillingPolicy } from "@/modules/branch-settings/schema";
import { getBranchBilling } from "@/modules/branch-settings/server/billing-service";

export const metadata: Metadata = { title: "นโยบายบิล" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/billing">;

export default function BillingPage({ params }: Props) {
  return (
    <>
      <PageHeader title="นโยบายบิล" description="VAT ค่าบริการ จ่ายก่อนหรือหลัง และวิธีรับชำระของสาขานี้" />
      <Suspense fallback={<BillingSkeleton />}>
        <Billing params={params} />
      </Suspense>
    </>
  );
}

async function Billing({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("branch.settings", { tenantId, branchId });
  let initial: BranchBillingPolicy | null = null;
  try {
    initial = await getBranchBilling(await createClient(), branchId);
  } catch (err) {
    unstable_rethrow(err);
    console.error("billing page: load failed", err);
    // The screen shows the error with a retry.
  }
  return <BillingScreen tenantId={tenantId} branchId={branchId} initial={initial} />;
}
