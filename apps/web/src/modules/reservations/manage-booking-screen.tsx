"use client";
import { useEffect, useState } from "react";
import { Badge, Button, ErrorNotice, Skeleton, useConfirm } from "@/components/ui";
import { ApiRequestError } from "@/lib/api/client";
import * as bookApi from "./api-client";
import { STATUS_LABEL, clock, longDate } from "./constants";
import type { BookingDetails } from "./schema";

type Load = { kind: "loading" } | { kind: "failed"; message: string; missing: boolean } | { kind: "ready"; data: BookingDetails };

/** The customer's link: their booking, and a cancel button until the booked time. */
export function ManageBookingScreen({ token }: { token: string }) {
  const confirm = useConfirm();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    bookApi.fetchBooking(token, ctrl.signal)
      .then((data) => setLoad({ kind: "ready", data }))
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        const missing = err instanceof ApiRequestError && err.status === 404;
        setLoad({ kind: "failed", missing, message: missing ? "ไม่พบการจองนี้ ลิงก์อาจไม่ครบ" : err instanceof Error ? err.message : "โหลดไม่สำเร็จ" });
      });
    return () => ctrl.abort();
  }, [token, attempt]);

  async function cancel() {
    const ok = await confirm({ title: "ยกเลิกการจองนี้?", description: "ยกเลิกแล้วโต๊ะจะเปิดให้คนอื่นจอง", confirmLabel: "ยกเลิกการจอง", tone: "danger" });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      setLoad({ kind: "ready", data: await bookApi.cancelBooking(token) });
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.body.message : "ยกเลิกไม่สำเร็จ ลองอีกครั้ง");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      {load.kind === "loading" && <Skeleton className="h-56" />}
      {load.kind === "failed" && (
        <ErrorNotice message={load.message} onRetry={load.missing ? undefined : () => { setLoad({ kind: "loading" }); setAttempt((n) => n + 1); }} />
      )}
      {load.kind === "ready" && (
        <article className="space-y-4 rounded-xl border border-stone-200 bg-white p-6 shadow-card">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-stone-500">การจองโต๊ะ</p>
              <h1 className="text-xl font-semibold text-stone-900">{load.data.branchName}</h1>
            </div>
            <Badge tone={load.data.status === "booked" ? "success" : load.data.status === "cancelled" ? "neutral" : "info"}>
              {STATUS_LABEL[load.data.status]}
            </Badge>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-stone-500">วันที่</dt><dd>{longDate(load.data.startsAt)}</dd>
            <dt className="text-stone-500">เวลา</dt><dd>{clock(load.data.startsAt)} น.</dd>
            <dt className="text-stone-500">จำนวน</dt><dd>{load.data.party} คน</dd>
            {load.data.area && <><dt className="text-stone-500">โซน</dt><dd>{load.data.area}</dd></>}
            {load.data.name && <><dt className="text-stone-500">ชื่อ</dt><dd>{load.data.name}</dd></>}
          </dl>
          {error && <ErrorNotice message={error} />}
          {load.data.canCancel ? (
            <Button variant="secondary" className="w-full" loading={busy} onClick={() => void cancel()}>ยกเลิกการจอง</Button>
          ) : load.data.status === "booked" && (
            <p className="text-sm text-stone-500">เลยเวลาจองแล้ว ถ้าต้องการเปลี่ยนแปลง กรุณาโทรหาร้าน</p>
          )}
        </article>
      )}
    </div>
  );
}
