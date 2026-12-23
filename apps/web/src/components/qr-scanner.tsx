"use client";
import { useEffect, useRef, useState } from "react";
import { Skeleton } from "@/components/ui";

const EVERY_MS = 150;
/** Frames are read at this width: enough for a QR held up to the camera, quick on a tablet. */
const READ_WIDTH = 640;

function cameraProblem(err: unknown): string {
  const name = err instanceof Error ? err.name : "";
  if (name === "NotAllowedError") return "ยังไม่ได้อนุญาตให้ใช้กล้อง เปิดสิทธิ์กล้องของเว็บนี้ในเบราว์เซอร์ หรือพิมพ์รหัสแทน";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "ไม่พบกล้องในเครื่องนี้ พิมพ์รหัสหรือใช้เครื่องสแกนแทน";
  return "เปิดกล้องไม่ได้ พิมพ์รหัสหรือใช้เครื่องสแกนแทน";
}

/**
 * Live camera view that reports each QR it reads (the same one many times a second
 * while it stays in view). Pictures never leave the device. The reader is loaded only
 * here; browsers' own BarcodeDetector is missing on iPads.
 */
export function QrScanner({ onRead }: { onRead: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const report = useRef(onRead);
  const [state, setState] = useState<{ kind: "starting" | "on" } | { kind: "failed"; message: string }>({ kind: "starting" });
  useEffect(() => { report.current = onRead; }, [onRead]);

  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stream: MediaStream | undefined;
    (async () => {
      try {
        // Missing on plain-http pages.
        if (!navigator.mediaDevices) throw new Error("no camera access");
        const [{ default: jsQR }, opened] = await Promise.all([
          import("jsqr"),
          navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment", width: { ideal: 1280 } } })
            // Closed while the browser was asking: turn the camera off again.
            .then((s) => { stream = s; if (gone) s.getTracks().forEach((t) => t.stop()); return s; }),
        ]);
        const el = video.current;
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (gone || !el || !ctx) return;
        el.srcObject = opened;
        await el.play();
        if (gone) return;
        setState({ kind: "on" });
        const read = () => {
          if (gone) return;
          if (el.videoWidth > 0) {
            const scale = Math.min(1, READ_WIDTH / el.videoWidth);
            canvas.width = Math.round(el.videoWidth * scale);
            canvas.height = Math.round(el.videoHeight * scale);
            ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
            const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const found = jsQR(frame.data, frame.width, frame.height, { inversionAttempts: "dontInvert" });
            if (found?.data) report.current(found.data);
          }
          timer = setTimeout(read, EVERY_MS);
        };
        read();
      } catch (err) {
        stream?.getTracks().forEach((t) => t.stop());
        if (!gone) setState({ kind: "failed", message: cameraProblem(err) });
      }
    })();
    return () => {
      gone = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  if (state.kind === "failed") return <p role="status" className="rounded-xl bg-stone-100 p-4 text-sm text-stone-700">{state.message}</p>;
  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-stone-900">
      <video ref={video} playsInline muted aria-label="ภาพจากกล้อง" className="size-full object-cover" />
      {state.kind === "starting"
        ? <Skeleton className="absolute inset-0 h-full rounded-none" />
        : <div aria-hidden className="pointer-events-none absolute inset-0 m-auto aspect-square h-3/5 rounded-2xl ring-4 ring-white/80" />}
    </div>
  );
}
