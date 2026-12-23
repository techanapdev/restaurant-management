"use client";
import { ErrorNotice, Skeleton } from "@/components/ui";
import { useTaxInfo } from "./hooks/use-tax-info";
import type { TaxInfo } from "./schema";
import { TaxForm } from "./ui/tax-form";

/** The shop's tax details. The owner edits; managers of the brand may look. The database checks both. */
export function TaxInfoScreen({ tenantId, initial }: { tenantId: string; initial: TaxInfo | null }) {
  const { info, error, busy, reload, save } = useTaxInfo(tenantId, initial);
  if (!info) return busy ? <TaxInfoSkeleton /> : <ErrorNotice message={error ?? "โหลดไม่สำเร็จ"} onRetry={() => void reload()} />;
  // A save remounts the form with what was stored; a refresh of the open bills keeps what is typed.
  return (
    <TaxForm key={info.savedAt ?? "new"} tenantId={tenantId} info={info} error={error} busy={busy}
      onSave={(b) => void save(b)} onRefresh={() => void reload()} />
  );
}

export function TaxInfoSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-44" />
      <Skeleton className="h-40" />
      <Skeleton className="h-72" />
    </div>
  );
}
