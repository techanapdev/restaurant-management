"use client";
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, EmptyState, ErrorNotice, Panel, useToast } from "@/components/ui";
import { date, num, thb } from "@/lib/format";
import { checkAlert, getWatch } from "./api-client";
import type { BranchWatch, StaffAlert } from "./schema";
import { WatchSettingsDialog } from "./watch-settings-dialog";

const REFRESH_MS = 60_000;

function describe(a: StaffAlert): { title: string; detail: string } {
  if (a.kind === "voids") return { title: "ยกเลิกรายการมากกว่าปกติ", detail: `${num(a.times)} รายการ รวม ${thb(a.amount)}` };
  if (a.kind === "discounts") return { title: "ให้ส่วนลดมากกว่าปกติ", detail: `${num(a.times)} บิล รวม ${thb(a.amount)}` };
  return { title: "เงินในลิ้นชักไม่ตรง", detail: `${a.amount < 0 ? "ขาด" : "เกิน"} ${thb(Math.abs(a.amount))}` };
}

/** Things a manager should look into: unusual cancels and discounts per person, and drawers that do not add up. */
export function StaffAlertsPanel({ branchId, initial }: { branchId: string; initial: BranchWatch }) {
  const [watch, setWatch] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const toast = useToast();

  const reload = useCallback(async (signal?: AbortSignal) => {
    try {
      setWatch(await getWatch(branchId, signal));
      setError(null);
    } catch (err) {
      if (!signal?.aborted) setError(err instanceof Error ? err.message : "โหลดรายการไม่สำเร็จ");
    }
  }, [branchId]);

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setInterval(() => document.visibilityState === "visible" && void reload(ctrl.signal), REFRESH_MS);
    return () => { clearInterval(t); ctrl.abort(); };
  }, [reload]);

  async function check(id: string) {
    setBusy(id);
    try {
      await checkAlert(id);
      await reload();
    } catch (err) {
      toast.error("บันทึกไม่สำเร็จ", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
  }

  const { settings, alerts, canEdit } = watch;
  return (
    <Panel title="เรื่องที่ควรตรวจ" description="30 วันล่าสุด ระบบแจ้งเจ้าของและผู้จัดการในกระดิ่งแจ้งเตือนด้วย"
      action={canEdit && <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>ตั้งเกณฑ์</Button>}>
      {error && <ErrorNotice message={error} onRetry={() => void reload()} />}
      {!settings.enabled && <p className="mb-3 text-sm text-amber-800">ปิดการแจ้งเตือนไว้ เรื่องใหม่จะไม่ขึ้นที่นี่</p>}
      {alerts.length === 0 ? <EmptyState icon="check" title="ไม่มีเรื่องที่ต้องตรวจ" /> : (
        <ul className="divide-y divide-stone-100">
          {alerts.map((a) => {
            const { title, detail } = describe(a);
            return (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-stone-900">{title}</p>
                  <p className="text-sm text-stone-600">{a.person} · {date(a.date)} · {detail}</p>
                </div>
                {a.checkedAt ? <Badge>ตรวจแล้ว{a.checkedBy ? ` โดย ${a.checkedBy}` : ""}</Badge>
                  : a.mine ? <Badge tone="warn">รอผู้จัดการคนอื่นตรวจ</Badge>
                  : <Button variant="secondary" loading={busy === a.id} disabled={busy !== null} onClick={() => void check(a.id)}>ตรวจแล้ว</Button>}
              </li>
            );
          })}
        </ul>
      )}
      {editing && <WatchSettingsDialog branchId={branchId} settings={settings} onClose={() => setEditing(false)}
        onSaved={(next) => { setWatch({ ...watch, settings: next }); setEditing(false); }} />}
    </Panel>
  );
}
