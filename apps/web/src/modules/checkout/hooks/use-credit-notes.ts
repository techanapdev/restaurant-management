"use client";
import { useState } from "react";
import { useToast } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import { useIdempotencyKey } from "@/hooks/use-idempotency-key";
import { useLiveQuery } from "@/hooks/use-live-query";
import * as checkoutApi from "../api-client";
import { printCreditNote } from "../lib/receipt";
import type { CreditNote, CreditNoteBody } from "../schema";

/** A bill's credit notes: load, issue (then print) and reprint. */
export function useCreditNotes(billId: string, onIssued: () => void) {
  const { data, error: loadError, reload } = useLiveQuery(`credit-notes:${billId}`, (s) => checkoutApi.fetchCreditNotes(billId, s), null, 60_000);
  const [failure, setFailure] = useState<string | null>(null);
  const { busy, run } = useActionRunner(setFailure, reload);
  const key = useIdempotencyKey();
  const toast = useToast();

  async function print(note: CreditNote) {
    try {
      const where = await printCreditNote(data?.receiptPrinter ?? null, billId, note);
      if (where === "bridge") toast.success("ส่งไปเครื่องพิมพ์ใบเสร็จแล้ว");
    } catch (err) {
      toast.error("พิมพ์ไม่สำเร็จ", err instanceof Error ? err.message : undefined);
    }
  }

  /** Resolves true once issued. The same details keep their id, so a retry after a timeout can't refund twice. */
  async function issue(body: Omit<CreditNoteBody, "id">): Promise<boolean> {
    const id = key.keyFor(`${billId}|${body.amount}|${body.refundMethod}|${body.reason}`);
    const note = await run(() => checkoutApi.issueCreditNote(billId, { ...body, id }));
    if (!note) return false;
    key.settle();
    toast.success(`ออกใบลดหนี้ ${note.number} แล้ว`);
    onIssued();
    void print(note);
    return true;
  }

  return { data, loadError, reload, failure, busy, issue, print };
}
