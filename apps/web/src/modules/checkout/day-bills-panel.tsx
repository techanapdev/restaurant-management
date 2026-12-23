"use client";
import { useState } from "react";
import { orderRef } from "@rm/restaurant";
import { Badge, Button, EmptyState, ErrorNotice, Input, LinkButton, Panel, Skeleton, useToast } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import { useLiveQuery } from "@/hooks/use-live-query";
import { thb, time } from "@/lib/format";
import { bkkDate } from "@/modules/reservations/constants";
import * as checkoutApi from "./api-client";
import { PAYMENT_LABELS } from "./payment-methods";
import type { DayBill } from "./schema";
import { CreditNotesDialog } from "./credit-notes-dialog";
import { VoidBillDialog } from "./ui/void-bill-dialog";

const FIRST = 20;

/** A day's paid bills of a branch, to look one up again or, on the same day, cancel it (managers). */
export function DayBillsPanel({ tenantId, branchId, canVoid, onVoided }: {
  tenantId: string;
  branchId: string;
  canVoid: boolean;
  /** The day's totals changed. */
  onVoided: () => void;
}) {
  /** Null = today. */
  const [date, setDate] = useState<string | null>(null);
  const today = bkkDate(new Date());
  const { data: bills, error, reload } = useLiveQuery(`day-bills:${branchId}:${date ?? ""}`, (s) => checkoutApi.fetchDayBills(branchId, date ?? undefined, s), {
    channel: `day-bills:${branchId}`, tables: ["bills"], filter: `branch_id=eq.${branchId}`,
  }, 60_000);
  const [voiding, setVoiding] = useState<DayBill | null>(null);
  const [crediting, setCrediting] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const { busy, run } = useActionRunner(setFailure, reload);
  const toast = useToast();

  return (
    <Panel title={date ? "บิลย้อนหลัง" : "บิลของวันนี้"}
      description={date ? "เปิดดู พิมพ์ใบเสร็จซ้ำ หรือออกใบกำกับภาษีให้ลูกค้าได้" : "เปิดดูบิลหรือพิมพ์ใบเสร็จซ้ำได้ ผู้จัดการยกเลิกบิลที่ชำระแล้วได้จนกว่าจะปิดรอบ"}
      action={<div className="w-40 shrink-0"><Input type="date" aria-label="วันที่ของบิล" max={today} value={date ?? today}
        onChange={(e) => { setAll(false); setDate(e.target.value && e.target.value < today ? e.target.value : null); }} /></div>}>
      {error && !bills ? <ErrorNotice message={error} onRetry={reload} />
        : !bills ? <Skeleton className="h-40" />
        : bills.length === 0 ? <EmptyState icon="receipt" title={date ? "วันนั้นไม่มีบิล" : "วันนี้ยังไม่มีบิลที่ชำระแล้ว"} />
        : (
          <>
            <ul className="divide-y divide-stone-100">
              {(all ? bills : bills.slice(0, FIRST)).map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <span className="w-14 text-sm tabular-nums text-stone-500">{time(b.closedAt)}</span>
                  <div className="min-w-40 flex-1">
                    <p className="font-medium text-stone-900">{b.label ?? "บิล"} <span className="font-mono text-xs font-normal text-stone-500">{orderRef(b.id)}</span></p>
                    <p className="text-sm text-stone-500">
                      {b.status === "voided"
                        ? `${b.voidReason}${b.voidedBy ? ` · โดย ${b.voidedBy}` : ""}${b.refundMethod === "cash" ? " · คืนเงินสด" : ""}`
                        : b.methods.map((m) => PAYMENT_LABELS[m]).join(", ")}
                    </p>
                  </div>
                  {b.status === "voided" && <Badge tone="danger">ยกเลิกแล้ว</Badge>}
                  {b.taxInvoice && <Badge tone="info">มีใบกำกับภาษี</Badge>}
                  {b.credited > 0 && <span className="text-sm text-stone-600">ลดหนี้แล้ว {thb(b.credited)}</span>}
                  <span className={b.status === "voided" ? "tabular-nums text-stone-400 line-through" : "font-medium tabular-nums"}>{thb(b.total)}</span>
                  {b.status === "paid" && (
                    <span className="flex gap-2">
                      {b.sessionId && <LinkButton size="sm" href={`/t/${tenantId}/b/${branchId}/checkout/${b.sessionId}`}>ดูบิล</LinkButton>}
                      {canVoid && !date && !b.taxInvoice && (
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setFailure(null); setVoiding(b); }}>ยกเลิกบิล</Button>
                      )}
                      {b.taxInvoice && (canVoid || b.credited > 0) && (
                        <Button size="sm" variant="ghost" onClick={() => setCrediting(b.id)}>{canVoid && b.credited < b.total ? "ออกใบลดหนี้" : "ใบลดหนี้"}</Button>
                      )}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {!all && bills.length > FIRST && (
              <div className="mt-3 text-center"><Button size="sm" variant="ghost" onClick={() => setAll(true)}>ดูทั้งหมด {bills.length} บิล</Button></div>
            )}
          </>
        )}
      {crediting && (
        <CreditNotesDialog key={crediting} billId={crediting} canIssue={canVoid} onClose={() => setCrediting(null)}
          onIssued={() => { reload(); onVoided(); }} />
      )}
      {voiding && (
        <VoidBillDialog key={voiding.id} total={voiding.total} cashOnly={voiding.methods.every((m) => m === "cash")}
          busy={busy} error={failure} onClose={() => !busy && setVoiding(null)}
          onVoid={async (body) => {
            if (await run(() => checkoutApi.voidBill(voiding.id, body))) {
              setVoiding(null);
              onVoided();
              toast.success("ยกเลิกบิลแล้ว", `คืนเงินลูกค้า ${thb(voiding.total)}`);
            }
          }} />
      )}
    </Panel>
  );
}
