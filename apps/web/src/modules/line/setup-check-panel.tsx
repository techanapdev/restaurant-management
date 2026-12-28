"use client";
import { useCallback, useEffect, useState } from "react";
import type { CheckStatus } from "@rm/platform/line";
import { Badge, Button, ErrorNotice, Icon, Panel, Skeleton, useToast, type IconName } from "@/components/ui";
import { useQrImage } from "@/hooks/use-qr-image";
import * as lineApi from "./api-client";
import type { LineSetupStatus } from "./schema";

const LOOK: Record<CheckStatus, { icon: IconName; className: string }> = {
  ok: { icon: "check-circle", className: "text-emerald-600" },
  todo: { icon: "info", className: "text-amber-600" },
  problem: { icon: "alert", className: "text-red-600" },
};

/**
 * Owner: is the shop's LINE set up right? Asks LINE with the stored token, sets the Webhook URL in LINE for them,
 * and has LINE send a test event, which also proves the channel secret. `stamp` changes whenever a setting is saved,
 * so the list follows what the owner just did.
 */
export function SetupCheckPanel({ tenantId, stamp }: { tenantId: string; stamp: string }) {
  const toast = useToast();
  const [status, setStatus] = useState<LineSetupStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"check" | "webhook" | "test" | null>("check");
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);
  const qr = useQrImage(status?.oa?.addFriendUrl ?? null);

  const load = useCallback((signal?: AbortSignal) =>
    lineApi.checkSetup(tenantId, signal).then(
      (next) => { setStatus(next); setError(null); },
      (err: unknown) => { if (!signal?.aborted) setError(err instanceof Error ? err.message : "ตรวจไม่สำเร็จ"); },
    ).finally(() => { if (!signal?.aborted) setBusy(null); }), [tenantId]);

  const check = () => {
    setBusy("check");
    setError(null);
    return load();
  };

  // Again whenever a setting was saved (stamp), so the list follows what the owner just did.
  useEffect(() => {
    const abort = new AbortController();
    void load(abort.signal);
    return () => abort.abort();
  }, [load, stamp]);

  async function act(what: "webhook" | "test") {
    setBusy(what);
    setTest(null);
    try {
      if (what === "webhook") {
        await lineApi.setWebhook(tenantId);
        toast.success("ตั้ง Webhook URL ใน LINE แล้ว");
      } else {
        setTest(await lineApi.testWebhook(tenantId));
      }
    } catch (err) {
      toast.error(what === "webhook" ? "ตั้ง Webhook URL ไม่สำเร็จ" : "ทดสอบไม่สำเร็จ", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
    if (what === "webhook") await check();
  }

  const copy = (text: string, done: string) => navigator.clipboard.writeText(text).then(() => toast.success(done), () => toast.error("คัดลอกไม่ได้"));
  const webhookUrl = status?.checks.find((c) => c.key === "webhook_url");
  const canTest = status?.ready.messages && status.checks.find((c) => c.key === "secret")?.status === "ok";
  const left = status?.checks.filter((c) => c.status !== "ok").length ?? 0;

  return (
    <Panel title="ความพร้อมของ LINE" description="ระบบถาม LINE ให้ว่าตั้งค่าครบหรือยัง และบอกว่าขั้นไหนเหลือ"
      action={status && <Badge tone={left === 0 ? "success" : "warn"}>{left === 0 ? "พร้อมใช้ครบ" : `เหลือ ${left} ขั้น`}</Badge>}>
      <div className="space-y-4">
        {!status && busy === "check" && <div className="space-y-2"><Skeleton className="h-6" /><Skeleton className="h-6" /><Skeleton className="h-6" /></div>}
        {error && <ErrorNotice message={error} onRetry={() => void check()} />}
        {status && (
          <>
            {status.oa && (
              <div className="flex flex-wrap items-center gap-4 rounded-lg bg-stone-50 p-3">
                {qr && status.oa.addFriendUrl && (
                  // eslint-disable-next-line @next/next/no-img-element -- a data URL drawn in the browser
                  <img src={qr} alt={`QR เพิ่มเพื่อน ${status.oa.name}`} className="size-24 rounded-md bg-white p-1" />
                )}
                <div className="min-w-0 flex-1 space-y-1 text-sm">
                  <p className="font-medium text-stone-900">{status.oa.name}{status.oa.basicId && <span className="ml-2 font-normal text-stone-500">{status.oa.basicId}</span>}</p>
                  <p className="text-stone-600">ให้ลูกค้าสแกน QR นี้เพื่อเพิ่มเพื่อน LINE OA ของร้าน</p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {status.oa.addFriendUrl && (
                      <Button size="sm" variant="secondary" onClick={() => void copy(status.oa!.addFriendUrl!, "คัดลอกลิงก์เพิ่มเพื่อนแล้ว")}><Icon name="copy" size={15} />ลิงก์เพิ่มเพื่อน</Button>
                    )}
                    {status.memberUrl && (
                      <Button size="sm" variant="secondary" onClick={() => void copy(status.memberUrl!, "คัดลอกลิงก์หน้าสมาชิกแล้ว")}><Icon name="copy" size={15} />ลิงก์หน้าสมาชิก</Button>
                    )}
                  </div>
                </div>
              </div>
            )}
            <ul className="space-y-2.5">
              {status.checks.map((c) => (
                <li key={c.key} className="flex items-start gap-2.5 text-sm">
                  <Icon name={LOOK[c.status].icon} size={18} className={`mt-px shrink-0 ${LOOK[c.status].className}`} />
                  <div className="min-w-0">
                    <p className="text-stone-900">{c.title}</p>
                    {c.fix && <p className="text-stone-600">{c.fix}</p>}
                  </div>
                </li>
              ))}
            </ul>
            {test && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${test.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>{test.message}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" loading={busy === "check"} disabled={busy !== null && busy !== "check"} onClick={() => void check()}><Icon name="refresh" size={15} />ตรวจอีกครั้ง</Button>
              {webhookUrl && webhookUrl.status === "todo" && (
                <Button variant="secondary" loading={busy === "webhook"} disabled={busy !== null} onClick={() => void act("webhook")}>ตั้ง Webhook URL ให้</Button>
              )}
              {canTest && (
                <Button loading={busy === "test"} disabled={busy !== null} onClick={() => void act("test")}>ทดสอบ webhook</Button>
              )}
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}
