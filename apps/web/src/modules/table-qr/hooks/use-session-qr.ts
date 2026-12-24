"use client";
import { useToast } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import { useLiveQuery } from "@/hooks/use-live-query";
import * as qrApi from "../api-client";

/** The QR to show for one party, and what staff can do with a visit's code. */
export function useSessionQr(sessionId: string) {
  const toast = useToast();
  const { data, error, setError, reload } = useLiveQuery(`session-qr:${sessionId}`, (signal) => qrApi.getSessionQr(sessionId, signal), null, 60_000);
  const { busy, run } = useActionRunner(setError, reload);
  return {
    qr: data, error, busy, reload,
    rotate: () => void run(() => qrApi.rotateSessionQr(sessionId)).then((r) => r && toast.success("สร้าง QR ใหม่แล้ว", "QR เดิมของรอบนี้ใช้ไม่ได้แล้ว")),
    print: () => void run(() => qrApi.printSessionQr(sessionId)).then((r) => r && toast.success("ส่งไปเครื่องพิมพ์ใบเสร็จแล้ว")),
  };
}
