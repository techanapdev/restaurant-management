"use client";
import { useMemo, useState } from "react";
import { transferTab, type TransferTab } from "@rm/platform/staff-transfers";
import { Button, EmptyState, ErrorNotice, Icon, PillTabs, Skeleton, useConfirm } from "@/components/ui";
import * as transfersApi from "./api-client";
import { useStaffTransfers } from "./hooks/use-staff-transfers";
import type { StaffTransfer, StaffTransfersData } from "./schema";
import { RejectDialog } from "./ui/reject-dialog";
import { RequestDialog } from "./ui/request-dialog";
import { TransferCard } from "./ui/transfer-card";

const EMPTY: Record<TransferTab, { title: string; body: string }> = {
  incoming: { title: "ไม่มีคำขอรออนุมัติ", body: "เมื่อสาขาอื่นขอส่งพนักงานมาที่สาขาของคุณ จะขึ้นที่นี่" },
  outgoing: { title: "ไม่มีคำขอที่ส่งไป", body: "ขอย้ายหรือยืมตัวพนักงานไปสาขาอื่นได้จากปุ่มด้านบน" },
  history: { title: "ยังไม่มีประวัติ", body: "คำขอที่อนุมัติ ไม่อนุมัติ หรือยกเลิกแล้วจะอยู่ที่นี่" },
};

/** Staff moves and loans: incoming (to approve), outgoing (waiting), history. */
export function StaffTransfersScreen({ tenantId, today, initial }: {
  tenantId: string;
  today: string;
  initial: StaffTransfersData | null;
}) {
  const { data, error, busy, reload, run } = useStaffTransfers(tenantId, initial);
  const confirm = useConfirm();
  const [requesting, setRequesting] = useState(false);
  const [rejecting, setRejecting] = useState<StaffTransfer | null>(null);

  const groups = useMemo(() => {
    const g: Record<TransferTab, StaffTransfer[]> = { incoming: [], outgoing: [], history: [] };
    for (const t of data?.transfers ?? []) g[transferTab(t)].push(t);
    return g;
  }, [data]);
  const [tab, setTab] = useState<TransferTab>(() => (groups.incoming.length > 0 || !initial ? "incoming" : "outgoing"));

  if (!data) {
    return error ? <ErrorNotice message={error} onRetry={() => void reload()} /> : <TransfersSkeleton />;
  }

  const canRequest = data.options.fromBranches.length > 0 && data.options.branches.length > 1;

  const approve = async (t: StaffTransfer) => {
    const ok = await confirm({
      title: t.kind === "loan" ? "อนุมัติการยืมตัว?" : "อนุมัติการย้ายสาขา?",
      description: t.kind === "loan"
        ? `${t.userName} จะทำงานที่${t.toBranchName}ได้ตามวันที่ขอ แล้วกลับสาขาเดิมเอง`
        : `${t.userName} จะย้ายไป${t.toBranchName}ทันที และไม่ได้อยู่${t.fromBranchName}อีก`,
      confirmLabel: "อนุมัติ",
    });
    if (ok) await run(() => transfersApi.decideTransfer(tenantId, t.id, { approve: true }), "อนุมัติแล้ว");
  };

  const cancel = async (t: StaffTransfer) => {
    const ok = await confirm({ title: "ยกเลิกคำขอนี้?", description: `${t.userName} ไป${t.toBranchName}`, confirmLabel: "ยกเลิกคำขอ", cancelLabel: "ไม่ยกเลิก", tone: "danger" });
    if (ok) await run(() => transfersApi.cancelTransfer(tenantId, t.id), "ยกเลิกคำขอแล้ว");
  };

  const list = groups[tab];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PillTabs
          label="คำขอ"
          value={tab}
          onChange={setTab}
          options={[
            { value: "incoming", label: `รออนุมัติ${groups.incoming.length ? ` (${groups.incoming.length})` : ""}` },
            { value: "outgoing", label: `ที่ส่งไป${groups.outgoing.length ? ` (${groups.outgoing.length})` : ""}` },
            { value: "history", label: "ประวัติ" },
          ]}
        />
        {canRequest && (
          <Button onClick={() => setRequesting(true)}>
            <Icon name="plus" size={16} /> ขอย้าย / ยืมตัว
          </Button>
        )}
      </div>

      {error && <ErrorNotice message={error} onRetry={() => void reload()} />}

      {list.length === 0 ? (
        <EmptyState icon="users" title={EMPTY[tab].title}
          action={tab === "outgoing" && canRequest ? <Button variant="secondary" onClick={() => setRequesting(true)}>ขอย้าย / ยืมตัว</Button> : undefined}>
          {EMPTY[tab].body}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-stone-200 rounded-xl bg-white px-4 ring-1 ring-stone-200">
          {list.map((t) => (
            <TransferCard key={t.id} transfer={t} today={today} busy={busy}
              onApprove={() => void approve(t)} onReject={() => setRejecting(t)} onCancel={() => void cancel(t)} />
          ))}
        </ul>
      )}

      {canRequest && (
        <RequestDialog
          open={requesting}
          options={data.options}
          today={today}
          busy={busy}
          onClose={() => setRequesting(false)}
          onSubmit={async (body) => {
            const sent = await run(() => transfersApi.requestTransfer(tenantId, body), "ส่งคำขอแล้ว รอสาขาปลายทางอนุมัติ");
            if (!sent) return false;
            setRequesting(false);
            setTab("outgoing");
            return true;
          }}
        />
      )}
      <RejectDialog
        transfer={rejecting}
        busy={busy}
        onClose={() => setRejecting(null)}
        onReject={(note) => {
          const t = rejecting;
          setRejecting(null);
          if (t) void run(() => transfersApi.decideTransfer(tenantId, t.id, { approve: false, note: note || undefined }), "ไม่อนุมัติคำขอแล้ว");
        }}
      />
    </div>
  );
}

/** Loading placeholder in the screen's shape: tabs, then a list. */
export function TransfersSkeleton() {
  return (
    <div className="space-y-4" aria-busy>
      <div className="flex justify-between gap-3">
        <Skeleton className="h-9 w-72 rounded-full" />
        <Skeleton className="h-10 w-36" />
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}
