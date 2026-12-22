"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Dialog, EmptyState, Panel } from "@/components/ui";
import * as buffetApi from "./api-client";
import type { BuffetAdmin, BuffetPackage, BuffetPackageBody } from "./schema";
import { BranchPricesForm } from "./ui/branch-prices-form";
import { NEW_PACKAGE, PackageEditor } from "./ui/package-editor";
import { PackageSummary } from "./ui/package-summary";

type Editing = { kind: "new" } | { kind: "edit"; pkg: BuffetPackage } | null;

/** Brand: buffet packages, and each branch's own prices for them. */
export function BuffetPackagesScreen({ tenantId, data }: { tenantId: string; data: BuffetAdmin }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Editing>(null);
  const [pricesFor, setPricesFor] = useState<string | null>(null);

  const save = async (body: BuffetPackageBody) => {
    if (editing?.kind === "edit") await buffetApi.updatePackage(editing.pkg.id, body);
    else await buffetApi.createPackage(tenantId, body);
    setEditing(null);
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <Button onClick={() => setEditing({ kind: "new" })}>+ เพิ่มแพ็กเกจ</Button>
      {data.packages.length === 0 && <EmptyState title="ยังไม่มีแพ็กเกจบุฟเฟต์" />}
      {data.packages.map((p) => (
        <Panel key={p.id} title={p.name}
          action={<Button size="sm" variant="secondary" onClick={() => setEditing({ kind: "edit", pkg: p })}>แก้ไข</Button>}>
          <PackageSummary pkg={p} />
          {data.branches.length > 0 && (
            <div className="mt-3 border-t border-stone-100 pt-3">
              <button type="button" className="text-sm font-medium text-amber-800 underline pointer-coarse:py-2"
                onClick={() => setPricesFor(pricesFor === p.id ? null : p.id)}>
                ราคาแต่ละสาขา ({Object.keys(p.branchPrices).length} สาขาตั้งเอง)
              </button>
              {pricesFor === p.id && (
                <ul className="mt-3 space-y-4">
                  {data.branches.map((b) => (
                    <li key={b.id}>
                      <p className="mb-1 text-sm font-medium">{b.name}</p>
                      <BranchPricesForm pkg={p} current={p.branchPrices[b.id]}
                        onSave={async (prices) => { await buffetApi.setBranchPrices(b.id, p.id, prices); router.refresh(); }} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Panel>
      ))}

      {editing && (
        <Dialog open title={editing.kind === "new" ? "เพิ่มแพ็กเกจบุฟเฟต์" : `แก้ไข ${editing.pkg.name}`} onClose={() => setEditing(null)} className="max-w-2xl">
          <PackageEditor key={editing.kind === "edit" ? editing.pkg.id : "new"} initial={editing.kind === "edit" ? editing.pkg : NEW_PACKAGE}
            items={data.items} onSave={save} onCancel={() => setEditing(null)} />
        </Dialog>
      )}
    </div>
  );
}
