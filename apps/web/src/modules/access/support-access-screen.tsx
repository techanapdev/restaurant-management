"use client";
import { useCallback, useState } from "react";
import { EmptyState, ErrorNotice, Panel, useConfirm, useToast } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import * as accessApi from "./api-client";
import type { SupportAccess, SupportOptions } from "./schema";
import { GrantSupportForm } from "./ui/grant-support-form";
import { SupportAccessList } from "./ui/support-access-list";
import { SupportRequestList } from "./ui/support-request-list";

/** The owner's page: answer who is asking, let someone in, and extend or end what was given. */
export function SupportAccessScreen({ tenantId, initial, initialOptions }: {
  tenantId: string;
  initial: SupportAccess[];
  initialOptions: SupportOptions;
}) {
  const [list, setList] = useState(initial);
  const [options, setOptions] = useState(initialOptions);
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();
  const toast = useToast();
  const reload = useCallback(() => {
    accessApi.fetchSupportAccess(tenantId).then(setList, () => undefined);
    accessApi.fetchSupportOptions(tenantId).then(setOptions, () => undefined);
  }, [tenantId]);
  const { busy, run } = useActionRunner(setError, reload);

  async function revoke(g: SupportAccess) {
    if (!(await confirm({ title: `ยกเลิกสิทธิ์ของ ${g.userName}?`, description: "จะเข้าร้านไม่ได้ทันที", confirmLabel: "ยกเลิกสิทธิ์", cancelLabel: "ไม่ยกเลิก", tone: "danger" }))) return;
    if (await run(() => accessApi.revokeSupportAccess(g.id))) toast.success("ยกเลิกสิทธิ์แล้ว");
  }

  return (
    <div className="space-y-6">
      {error && <ErrorNotice message={error} />}
      {options.requests.length > 0 && (
        <Panel title="มีคนขอเข้าร้าน" description="ยังเข้าไม่ได้จนกว่าคุณอนุญาต">
          <SupportRequestList requests={options.requests} busy={busy}
            onDecide={(id, body) => void run(() => accessApi.decideSupportRequest(id, body)).then((r) => r && toast.success(body.approve ? "ให้สิทธิ์แล้ว" : "แจ้งว่าไม่อนุญาตแล้ว"))} />
        </Panel>
      )}
      <Panel title="ให้สิทธิ์เข้าร้าน" description={`เลือกคนจาก${options.organisation} ทุกการแก้ไขถูกบันทึกว่าใครทำ และคุณยกเลิกได้ทุกเมื่อ`}>
        {options.people.length === 0 ? <EmptyState icon="users" title="ยังไม่มีคนให้เลือก">ติดต่อทีมที่ดูแลร้านของคุณ</EmptyState> : (
          <GrantSupportForm people={options.people} busy={busy} onGrant={async (body) => {
            const ok = await run(() => accessApi.grantSupportAccess(tenantId, body));
            if (ok) toast.success("ให้สิทธิ์แล้ว");
            return !!ok;
          }} />
        )}
      </Panel>
      <Panel title="สิทธิ์ที่เคยให้">
        <SupportAccessList list={list} busy={busy} onRevoke={(g) => void revoke(g)}
          onRenew={(g, days) => void run(() => accessApi.renewSupportAccess(g.id, days)).then((r) => r && toast.success(`${g.userName} ใช้สิทธิ์ได้อีก ${days} วัน`))} />
      </Panel>
    </div>
  );
}
