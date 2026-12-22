"use client";
import { ErrorNotice, Skeleton } from "@/components/ui";
import { useBillingPolicy } from "./hooks/use-billing-policy";
import type { BranchBillingPolicy } from "./schema";
import { BillingForm } from "./ui/billing-form";

/**
 * Branch bill policy (VAT, service charge, pay first / after, payment methods).
 * The database checks branch.settings and the limits; this only edits and previews.
 */
export function BillingScreen({ tenantId, branchId, initial }: {
  tenantId: string;
  branchId: string;
  initial: BranchBillingPolicy | null;
}) {
  const { policy, loadError, loading, saving, reload, save } = useBillingPolicy(branchId, initial);

  if (!policy) {
    return loading ? <BillingSkeleton /> : <ErrorNotice message={loadError ?? "โหลดไม่สำเร็จ"} onRetry={() => void reload()} />;
  }
  // Remount the form with the saved values after each save.
  return <BillingForm key={JSON.stringify(policy)} initial={policy} tenantId={tenantId} saving={saving} onSave={(b) => void save(b)} />;
}

export function BillingSkeleton() {
  return (
    <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)]">
      <div className="space-y-4">
        <Skeleton className="h-36" />
        <Skeleton className="h-32" />
        <Skeleton className="h-36" />
        <Skeleton className="h-40" />
      </div>
      <Skeleton className="h-72" />
    </div>
  );
}
