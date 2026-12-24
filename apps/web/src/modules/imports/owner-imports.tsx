"use client";
import { useCallback, useState } from "react";
import { Badge, Button, ErrorNotice, Panel, useToast } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import { date, num, time } from "@/lib/format";
import * as importApi from "./api-client";
import type { OwnerImport } from "./schema";
import { ImportCounts } from "./ui/import-counts";
import { SOURCE } from "./ui/labels";

/** The owner's side: what the setup team wants to bring in, and the yes. Members need their own. */
export function OwnerImports({ tenantId, initial }: { tenantId: string; initial: OwnerImport[] }) {
  const [list, setList] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const reload = useCallback(() => void importApi.fetchOwnerImports(tenantId).then(setList, () => undefined), [tenantId]);
  const { busy, run } = useActionRunner(setError, reload);
  if (list.length === 0) return null;

  async function approve(i: OwnerImport, members: boolean) {
    if (await run(() => importApi.approveImport(i.id, { checkedAt: i.checkedAt, members }))) toast.success("อนุมัติแล้ว แจ้งทีมเซตอัปให้แล้ว");
  }

  return (
    <Panel title="นำเข้าข้อมูลจาก POS เดิม" description="ทีมเซตอัปเตรียมไว้ให้ ยังไม่เข้าร้านจนกว่าคุณอนุมัติ" className="mb-6">
      {error && <div className="mb-4"><ErrorNotice message={error} /></div>}
      <ul className="space-y-6">
        {list.map((i) => <OwnerImportRow key={`${i.id}/${i.checkedAt}`} item={i} busy={busy} onApprove={(members) => void approve(i, members)} />)}
      </ul>
    </Panel>
  );
}

function OwnerImportRow({ item: i, busy, onApprove }: { item: OwnerImport; busy: boolean; onApprove: (members: boolean) => void }) {
  const m = i.counts?.members;
  const people = m ? m.created + m.updated + m.unchanged : 0;
  const [members, setMembers] = useState(false);
  const state = i.status === "done" ? "นำเข้าแล้ว" : i.approved ? "อนุมัติแล้ว" : "รออนุมัติ";
  const askMembers = people > 0 && !i.membersApproved && i.status === "checked";
  return (
    <li className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium text-stone-900">{SOURCE[i.source].label}</span>
        <Badge tone={i.status === "done" || i.approved ? "success" : "warn"}>{state}</Badge>
        <span className="text-sm text-stone-600">{i.by} · {date(i.askedAt)} {time(i.askedAt)}</span>
      </div>
      {i.status === "checked" && i.counts && <ImportCounts counts={i.counts} />}
      {askMembers && (
        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
          <input type="checkbox" checked={members} disabled={busy} onChange={(e) => setMembers(e.target.checked)} className="mt-0.5 size-5 accent-brand-700" />
          <span>
            <span className="block font-medium text-stone-900">อนุมัติข้อมูลสมาชิกด้วย ({num(people)} คน)</span>
            <span className="block text-stone-600">
              ชื่อ เบอร์โทร และแต้มของลูกค้าร้านคุณ ร้านต้องมีสิทธิ์ใช้ข้อมูลนี้
              {(i.membersWithoutConsent ?? 0) > 0 && ` ${num(i.membersWithoutConsent!)} คนไม่มีหลักฐานยินยอมรับข่าวสาร ระบบจะไม่ส่งข่าวให้`}
            </span>
          </span>
        </label>
      )}
      {i.status === "checked" && (!i.approved || askMembers) && (
        <Button loading={busy} disabled={i.approved && !members} onClick={() => onApprove(members)}>
          {i.approved ? "อนุมัติสมาชิกเพิ่ม" : members || people === 0 ? "อนุมัติทั้งหมด" : "อนุมัติ ไม่รวมสมาชิก"}
        </Button>
      )}
    </li>
  );
}
