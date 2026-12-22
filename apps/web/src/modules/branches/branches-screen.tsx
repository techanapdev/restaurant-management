"use client";
/*
 * Branches (owner / brand manager): list, add within the plan's quota, rename,
 * close and reopen. The database enforces the quota and refuses closing the
 * last branch or one with open tables/bills; this screen explains and confirms.
 */
import { useState } from "react";
import { Button, EmptyState, ErrorNotice, Icon, Skeleton, useConfirm } from "@/components/ui";
import { useBranches } from "./hooks/use-branches";
import type { BranchRow } from "./schema";
import { BranchFormDialog } from "./ui/branch-form-dialog";
import { BranchList } from "./ui/branch-list";
import { QuotaSummary } from "./ui/quota-summary";

export function BranchesScreen({ tenantId }: { tenantId: string }) {
  const { data, error, reload, busy, create, update, setActive } = useBranches(tenantId);
  const confirm = useConfirm();
  const [dialog, setDialog] = useState<{ mode: "create" } | { mode: "edit"; branch: BranchRow } | null>(null);

  if (!data) {
    return error ? <ErrorNotice message={`โหลดรายการสาขาไม่ได้ · ${error}`} onRetry={reload} /> : <BranchesSkeleton />;
  }

  const full = data.quota.used >= data.quota.limit;

  async function toggle(b: BranchRow, active: boolean) {
    const ok = await confirm(
      active
        ? { title: `เปิดใช้ “${b.name}” อีกครั้ง?`, description: "สาขานี้จะนับรวมในจำนวนสาขาของแพ็กเกจ", confirmLabel: "เปิดใช้" }
        : {
            title: `ปิดสาขา “${b.name}”?`,
            description: b.openTables + b.openBills > 0
              ? "สาขานี้ยังมีโต๊ะหรือบิลที่เปิดอยู่ ต้องเช็กบิลและปิดโต๊ะให้หมดก่อน"
              : "พนักงานจะใช้สาขานี้ไม่ได้ ข้อมูลยอดขายเดิมยังอยู่ และเปิดใช้อีกครั้งได้ภายหลัง",
            confirmLabel: "ปิดสาขา",
            tone: "danger",
          },
    );
    if (ok) await setActive(b.id, active);
  }

  return (
    <div className="space-y-4">
      {error && <ErrorNotice message={`ข้อมูลอาจไม่ล่าสุด · ${error}`} onRetry={reload} />}
      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
        <QuotaSummary quota={data.quota} />
        <Button onClick={() => setDialog({ mode: "create" })} disabled={busy || full} className="md:mt-5">
          <Icon name="plus" size={16} />
          เพิ่มสาขา
        </Button>
      </div>

      {data.branches.length === 0 ? (
        <EmptyState icon="store" title="ยังไม่มีสาขา" action={!full && <Button onClick={() => setDialog({ mode: "create" })}>เพิ่มสาขาแรก</Button>}>
          เพิ่มสาขาเพื่อเริ่มรับออร์เดอร์
        </EmptyState>
      ) : (
        <BranchList
          tenantId={tenantId}
          branches={data.branches}
          busy={busy}
          canReopen={!full}
          onEdit={(branch) => setDialog({ mode: "edit", branch })}
          onSetActive={(b, active) => void toggle(b, active)}
        />
      )}

      {dialog?.mode === "create" && (
        <BranchFormDialog
          mode="create"
          busy={busy}
          onClose={() => setDialog(null)}
          onSubmit={async (v) => { if (await create(v)) setDialog(null); }}
        />
      )}
      {dialog?.mode === "edit" && (
        <BranchFormDialog
          mode="edit"
          initial={dialog.branch}
          busy={busy}
          onClose={() => setDialog(null)}
          onSubmit={async (v) => { if (await update(dialog.branch.id, { name: v.name, address: v.address })) setDialog(null); }}
        />
      )}
    </div>
  );
}

/** Loading shape: quota card, then a few branch rows. */
export function BranchesSkeleton() {
  return (
    <div className="space-y-4" aria-busy>
      <Skeleton className="h-28" />
      <Skeleton className="h-56" />
    </div>
  );
}
