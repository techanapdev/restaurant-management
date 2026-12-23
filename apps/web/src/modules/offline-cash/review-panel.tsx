"use client";
/** Offline cash for managers, on the day-close page: what needs a decision, and what came in this week. */
import { ErrorNotice, Panel, useConfirm, useToast } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import { useLiveQuery } from "@/hooks/use-live-query";
import { date, thb, time } from "@/lib/format";
import { fetchOfflinePayments, resolveOfflinePayment } from "./api-client";
import type { OfflinePaymentRow, ResolveBody } from "./schema";
import { ReviewRow } from "./ui/review-row";

const DONE_TEXT = { settled: "ปิดบิลแล้ว", accepted: "ผู้จัดการรับแล้ว", handled: "จัดการแล้ว ไม่เป็นยอดขาย", needs_review: "รอตรวจ" };

export function OfflineReviewPanel({ branchId, canResolve, onChanged }: { branchId: string; canResolve: boolean; onChanged: () => void }) {
  const { data, error, setError, reload } = useLiveQuery(`offline:${branchId}`, (signal) => fetchOfflinePayments(branchId, signal), null, 60_000);
  const { busy, run } = useActionRunner(setError, reload);
  const confirm = useConfirm();
  const toast = useToast();

  async function resolve(row: OfflinePaymentRow, body: ResolveBody) {
    if (body.action === "accept") {
      const short = row.serverTotal !== null && row.serverTotal > row.amount;
      const ok = await confirm({
        title: `รับ ${thb(row.amount)} เป็นยอดขายของวันนี้?`,
        description: [
          "ระบบจะคิดยอดโต๊ะใหม่แล้วบันทึกการชำระ รอบที่ปิดแล้วไม่เปลี่ยน",
          short ? (body.shortfall === "discount" ? "ส่วนที่ขาดจะเป็นส่วนลด" : "ส่วนที่ขาดจะค้างอยู่ที่โต๊ะ") : "ถ้ารับเกินบิล ส่วนเกินจะบันทึกเป็นเงินเข้าลิ้นชัก",
          "ถ้ารับเงินก่อนเปิดลิ้นชักปัจจุบัน จะบันทึกเงินออกเท่ากัน เพราะนับไปแล้ว",
        ].join(" · "),
        confirmLabel: "รับเป็นยอดขาย",
      });
      if (!ok) return;
    }
    if (await run(() => resolveOfflinePayment(row.id, body))) {
      toast.success(body.action === "accept" ? "บันทึกเป็นยอดขายแล้ว" : "บันทึกแล้ว");
      onChanged();
    }
  }

  if (!data?.length) return error ? <ErrorNotice message={error} onRetry={reload} /> : null;
  const waiting = data.filter((r) => r.status === "needs_review");
  const rest = data.filter((r) => r.status !== "needs_review");
  return (
    <Panel title="เงินสดที่รับตอนออฟไลน์" description={waiting.length > 0 ? `รอตรวจ ${waiting.length} รายการ` : "ไม่มีรายการรอตรวจ"}>
      {error && <ErrorNotice message={error} onRetry={reload} />}
      {waiting.length > 0 && (
        <ul className="divide-y divide-stone-200">
          {waiting.map((r) => <ReviewRow key={r.id} row={r} canResolve={canResolve} busy={busy} onResolve={(b) => void resolve(r, b)} />)}
        </ul>
      )}
      {rest.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer content-center text-sm">7 วันล่าสุด ({rest.length})</summary>
          <ul className="divide-y divide-stone-100 text-sm">
            {rest.map((r) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-x-3 py-2">
                <span>{r.label} · รับ {date(r.takenAt)} {time(r.takenAt)} · ส่ง {date(r.syncedAt)} {time(r.syncedAt)}
                  <span className="block text-stone-600">{DONE_TEXT[r.status]}{r.resolvedBy ? ` โดย ${r.resolvedBy}` : ""}{r.note ? ` · ${r.note}` : ""}</span></span>
                <span className="tabular-nums">{thb(r.amount)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}
