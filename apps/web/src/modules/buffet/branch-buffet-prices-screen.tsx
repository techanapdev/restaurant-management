"use client";
import { useRouter } from "next/navigation";
import { EmptyState, Panel } from "@/components/ui";
import * as buffetApi from "./api-client";
import type { BuffetAdmin } from "./schema";
import { BranchPricesForm } from "./ui/branch-prices-form";
import { PackageSummary } from "./ui/package-summary";

/** Branch manager: this branch's own buffet prices (empty = the brand's). */
export function BranchBuffetPricesScreen({ branchId, data }: { branchId: string; data: BuffetAdmin }) {
  const router = useRouter();
  const packages = data.packages.filter((p) => p.active);
  if (packages.length === 0) return <EmptyState title="แบรนด์ยังไม่มีแพ็กเกจบุฟเฟต์" />;
  return (
    <div className="space-y-4">
      {packages.map((p) => (
        <Panel key={p.id} title={p.name}>
          <p className="mb-1 text-xs text-stone-500">ราคาแบรนด์</p>
          <PackageSummary pkg={p} />
          <div className="mt-4">
            <BranchPricesForm pkg={p} current={p.branchPrices[branchId]}
              onSave={async (prices) => { await buffetApi.setBranchPrices(branchId, p.id, prices); router.refresh(); }} />
          </div>
        </Panel>
      ))}
    </div>
  );
}
