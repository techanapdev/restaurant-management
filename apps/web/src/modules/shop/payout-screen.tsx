"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, ErrorNotice, Panel } from "@/components/ui";
import { date } from "@/lib/format";
import * as shopApi from "./api-client";
import type { BranchPayout, Readiness } from "./schema";
import { PayoutForm } from "./ui/payout-form";
import { ReadinessChecklist } from "./ui/readiness-checklist";

/**
 * Payout details per branch and opening the shop. Before opening, the setup
 * team and managers fill payout in; the owner opens the shop; after that only
 * the owner changes payout (the database enforces it; this only hides forms).
 */
export function PayoutScreen({ tenantId, readiness, branches, canEditBeforeOpen }: {
  tenantId: string;
  readiness: Readiness;
  branches: BranchPayout[];
  canEditBeforeOpen: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const opened = readiness.openedAt !== null;
  const canEdit = opened ? readiness.isOwner : readiness.isOwner || canEditBeforeOpen;

  async function open() {
    setOpening(true);
    setError(null);
    try {
      await shopApi.openShop(tenantId);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "เปิดร้านไม่สำเร็จ");
    } finally {
      setOpening(false);
    }
  }

  return (
    <div className="space-y-6">
      <Panel title="การเปิดร้าน" action={opened ? <Badge tone="success">เปิดแล้ว {date(readiness.openedAt!)}</Badge> : <Badge tone="warn">ยังไม่เปิด</Badge>}>
        {opened ? (
          <p className="text-sm text-stone-600">ร้านเปิดแล้ว เฉพาะเจ้าของร้านเปลี่ยนบัญชีรับเงินได้ และเจ้าของได้รับแจ้งเตือนทุกครั้งที่มีการเปลี่ยน</p>
        ) : (
          <div className="space-y-4">
            <ReadinessChecklist checks={readiness.checks} />
            {error && <ErrorNotice message={error} />}
            {readiness.isOwner ? (
              <div className="space-y-1">
                <Button onClick={open} disabled={!readiness.ready || opening}>{opening ? "กำลังเปิดร้าน…" : "ตรวจแล้ว เปิดร้าน"}</Button>
                <p className="text-xs text-stone-500">เมื่อเปิดแล้ว ทีมเซตอัปและผู้จัดการจะเปลี่ยนบัญชีรับเงินไม่ได้อีก</p>
              </div>
            ) : (
              <p className="text-sm text-stone-500">เจ้าของร้านเป็นคนกดเปิดร้านเมื่อตรวจข้อมูลครบแล้ว</p>
            )}
          </div>
        )}
      </Panel>
      {branches.map((b) => (
        <Panel key={b.branchId} title={`บัญชีรับเงิน · ${b.branchName}`}>
          <PayoutForm value={b.payout} disabled={!canEdit} onSave={async (body) => {
            await shopApi.setBranchPayout(b.branchId, body);
            router.refresh();
          }} />
          {!canEdit && <p className="mt-2 text-xs text-stone-500">เฉพาะเจ้าของร้านแก้ไขได้</p>}
        </Panel>
      ))}
    </div>
  );
}
