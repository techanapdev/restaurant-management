"use client";
import { useEffect, useState } from "react";
import { Button, ErrorNotice, useConfirm, useToast } from "@/components/ui";
import { num } from "@/lib/format";
import * as lineApi from "./api-client";
import type { LineCouponStatus, SendRound } from "./schema";

const STOPPED: Record<NonNullable<SendRound["stopped"]>, string> = {
  token: "LINE ไม่รับ token ของร้าน ใส่ token ใหม่ที่หน้าเชื่อม LINE แล้วกดส่งต่อ",
  quota: "โควตาข้อความของ LINE OA เดือนนี้หมดแล้ว เพิ่มแพ็กเกจหรือรอเดือนใหม่ แล้วกดส่งต่อ",
};

/** Send a coupon promotion to members on LINE who agreed to news and offers, one personal coupon each. */
export function LineCouponSender({ promotionId, name, usable, onIssued }: {
  promotionId: string;
  name: string;
  /** The promotion is on and not over. */
  usable: boolean;
  onIssued: () => void;
}) {
  const confirm = useConfirm();
  const toast = useToast();
  const [status, setStatus] = useState<LineCouponStatus | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    lineApi.fetchCouponStatus(promotionId, ctrl.signal).then(setStatus)
      .catch((err: unknown) => { if (!ctrl.signal.aborted) setError(err instanceof Error ? err.message : "โหลดสถานะ LINE ไม่ได้"); });
    return () => ctrl.abort();
  }, [promotionId, attempt]);

  /** Send in rounds until none are left or LINE says stop. */
  async function send(total: number, retryFailed = false) {
    setError(null);
    setProgress({ done: 0, total });
    let sent = 0;
    let failed = 0;
    try {
      for (let first = true, more = true; more; first = false) {
        const r = await lineApi.sendCoupons(promotionId, first && retryFailed);
        sent += r.sent;
        failed += r.failed;
        more = r.more;
        setProgress({ done: sent + failed, total });
        if (r.stopped) setError(STOPPED[r.stopped]);
      }
      if (sent > 0) toast.success(`ส่งคูปองแล้ว ${num(sent)} คน`, failed > 0 ? `ส่งไม่สำเร็จ ${num(failed)} คน` : undefined);
      else if (failed > 0) toast.error(`ส่งไม่สำเร็จ ${num(failed)} คน`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ส่งไม่สำเร็จ กดส่งต่อได้");
    } finally {
      setProgress(null);
      setAttempt((n) => n + 1);
      onIssued();
    }
  }

  async function start(count: number) {
    const batch = Math.min(count, 500);
    const ok = await confirm({
      title: `ส่งคูปอง “${name}” ทาง LINE?`,
      description: `ออกคูปองคนละ 1 ใบและส่งข้อความถึงสมาชิก ${num(batch)} คน ใช้โควตาข้อความของร้าน ${num(batch)} ข้อความ`,
      confirmLabel: "ส่งคูปอง",
    });
    if (!ok) return;
    try {
      setProgress({ done: 0, total: batch });
      await send((await lineApi.queueCoupons(promotionId)).queued);
    } catch (err) {
      setProgress(null);
      setError(err instanceof Error ? err.message : "ส่งไม่สำเร็จ");
    }
  }

  if (!status) return error ? <ErrorNotice message={error} onRetry={() => { setError(null); setAttempt((n) => n + 1); }} /> : <p className="text-sm text-stone-500" aria-busy="true">กำลังดูสถานะ LINE…</p>;
  if (!status.connected && status.sent + status.failed + status.waiting === 0) {
    return <p className="text-sm text-stone-500">ส่งคูปองทาง LINE ได้เมื่อเจ้าของร้านเชื่อม Messaging API ที่หน้า “เชื่อม LINE”</p>;
  }
  const busy = progress !== null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm text-stone-600">
        <span className="min-w-48 flex-1">
          ส่งทาง LINE ได้อีก <span className="font-semibold tabular-nums text-stone-900">{num(status.eligible)}</span> คน
          {status.sent > 0 && ` · ส่งแล้ว ${num(status.sent)}`}
          {status.failed > 0 && ` · ไม่สำเร็จ ${num(status.failed)}`}
          {status.waiting > 0 && ` · รอส่ง ${num(status.waiting)}`}
        </span>
        {status.waiting > 0 && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void send(status.waiting)}>ส่งต่อ</Button>}
        {status.failed > 0 && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void send(status.failed, true)}>ส่งที่ไม่สำเร็จอีกครั้ง</Button>}
        <Button size="sm" variant="secondary" loading={busy} disabled={busy || !usable || !status.connected || status.eligible === 0}
          onClick={() => void start(status.eligible)}>ส่งคูปองทาง LINE</Button>
      </div>
      {progress && (
        <div className="space-y-1">
          <progress className="h-2 w-full accent-brand-700" value={progress.done} max={progress.total} aria-label="ความคืบหน้าการส่ง" />
          <p className="text-xs text-stone-500" role="status">ส่งแล้ว {num(progress.done)} จาก {num(progress.total)} อย่าเพิ่งปิดหน้านี้</p>
        </div>
      )}
      {status.eligible === 0 && status.waiting === 0 && !busy && (
        <p className="text-xs text-stone-500">ส่งได้เฉพาะสมาชิกที่เชื่อม LINE ยินยอมรับข่าวสาร และยังไม่มีคูปองนี้ที่ยังไม่ใช้</p>
      )}
      {error && <ErrorNotice message={error} />}
    </div>
  );
}
