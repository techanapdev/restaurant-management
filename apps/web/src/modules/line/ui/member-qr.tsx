"use client";
import { useCallback, useEffect, useState } from "react";
import { formatScanCode } from "@rm/platform/membership";
import { Dialog, ErrorNotice, Skeleton } from "@/components/ui";
import { useQrImage } from "@/hooks/use-qr-image";
import type { ScanCode } from "../schema";

type Shown = { kind: "loading" } | { kind: "failed"; message: string } | { kind: "ready"; code: string; until: number };

/**
 * The QR staff scan at the counter, with its digits for typing. It lasts two minutes
 * and works once; while this stays open a new one is fetched as the old one runs out.
 */
export function MemberQr({ title, description, load, onClose }: {
  title: string;
  description: string;
  load: () => Promise<ScanCode>;
  onClose: () => void;
}) {
  const [shown, setShown] = useState<Shown>({ kind: "loading" });
  const [now, setNow] = useState(0);
  const src = useQrImage(shown.kind === "ready" ? shown.code : null);

  const refresh = useCallback(async () => {
    try {
      const { code, expiresIn } = await load();
      const at = Date.now();
      setNow(at);
      setShown({ kind: "ready", code, until: at + expiresIn * 1000 });
    } catch (err) {
      setShown({ kind: "failed", message: err instanceof Error ? err.message : "เปิด QR ไม่สำเร็จ" });
    }
  }, [load]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set only after the request answers
  useEffect(() => { void refresh(); }, [refresh]);

  const until = shown.kind === "ready" ? shown.until : null;
  useEffect(() => {
    if (until === null) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      // A phone in a pocket doesn't ask for more; it does as soon as it is looked at again.
      if (Date.now() < until || document.hidden) return;
      clearInterval(timer);
      setShown({ kind: "loading" });
      void refresh();
    }, 1000);
    return () => clearInterval(timer);
  }, [until, refresh]);

  const left = until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
  return (
    <Dialog open title={title} description={description} onClose={onClose} size="sm">
      {shown.kind === "failed" ? (
        <ErrorNotice message={shown.message} onRetry={() => { setShown({ kind: "loading" }); void refresh(); }} />
      ) : (
        <div className="space-y-3 text-center">
          <div className="mx-auto aspect-square w-60 max-w-full">
            {/* eslint-disable-next-line @next/next/no-img-element -- data URL made on this phone */}
            {src ? <img src={src} alt="QR สำหรับให้พนักงานสแกน" className="size-full" /> : <Skeleton className="h-full" />}
          </div>
          <p className="h-9 font-mono text-3xl font-semibold tracking-wider tabular-nums">{shown.kind === "ready" && formatScanCode(shown.code)}</p>
          <p className="text-sm tabular-nums text-stone-600">
            {shown.kind === "ready" ? `เปลี่ยนใหม่ใน ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} นาที` : "กำลังสร้าง QR"}
          </p>
        </div>
      )}
    </Dialog>
  );
}
