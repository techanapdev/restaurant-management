"use client";
import { useCallback, useState } from "react";
import { Badge, Button, EmptyState, ErrorNotice } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import { date, num } from "@/lib/format";
import * as accessApi from "./api-client";
import type { SupportAccess } from "./schema";

/** The owner's list of setup-team access: renew for 30 days, or end it now. */
export function SupportAccessScreen({ tenantId, initial }: { tenantId: string; initial: SupportAccess[] }) {
  const [list, setList] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const reload = useCallback(() => {
    accessApi.fetchSupportAccess(tenantId).then(setList, () => undefined);
  }, [tenantId]);
  const { busy, run } = useActionRunner(setError, reload);

  if (list.length === 0) {
    return <EmptyState title="ยังไม่เคยให้สิทธิ์ใคร">ทีมเซตอัปได้สิทธิ์เมื่อคุณยินยอมตอนรับคำเชิญ</EmptyState>;
  }
  return (
    <div className="space-y-3">
      {error && <ErrorNotice message={error} />}
      <ul className="divide-y divide-stone-200 rounded-xl bg-white px-4 ring-1 ring-stone-200">
        {list.map((g) => (
          <li key={g.id} className="flex flex-wrap items-center gap-3 py-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{g.userName}</span>
                <span className="text-sm text-stone-500">{g.organisation}</span>
                {g.active ? <Badge tone="success">ใช้งานได้</Badge> : <Badge>สิ้นสุดแล้ว</Badge>}
              </div>
              <div className="mt-1 text-sm text-stone-600">
                {g.roleName} · {date(g.startsAt)} – {date(g.revokedAt ?? g.expiresAt)}
                {g.revokedAt ? " (ยกเลิก)" : ""} · {g.reason}
              </div>
              <div className="text-xs text-stone-500">แก้ไขข้อมูลร้านไป {num(g.changes)} รายการในนามสิทธิ์นี้</div>
            </div>
            <div className="flex gap-2">
              {g.renewable && (
                <Button size="sm" variant="secondary" disabled={busy}
                  onClick={() => run(() => accessApi.renewSupportAccess(g.id))}>
                  {g.active ? "ต่ออายุ 30 วัน" : "ให้สิทธิ์อีก 30 วัน"}
                </Button>
              )}
              {g.active && (confirming === g.id ? (
                <>
                  <Button size="sm" variant="danger" disabled={busy}
                    onClick={() => run(() => accessApi.revokeSupportAccess(g.id)).then(() => setConfirming(null))}>
                    ยืนยันยกเลิก
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>ไม่ยกเลิก</Button>
                </>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setConfirming(g.id)}>ยกเลิกสิทธิ์</Button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
