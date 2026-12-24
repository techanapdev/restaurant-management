"use client";
import { useState } from "react";
import { Button, Icon } from "@/components/ui";
import { useQrImage } from "@/hooks/use-qr-image";
import { printQrLabels } from "../lib/print-qr";
import { qrOrderUrl } from "../lib/qr-url";

/** A code large enough to scan from the screen, with printing and replacing it. */
export function QrCard({ token, title, printTitle, note, rotateLabel, busy, onRotate, onPrintReceipt }: {
  token: string | null;
  title: string;
  /** Under the code on paper. */
  printTitle: string;
  note: string;
  /** What confirming a new code does. */
  rotateLabel: string;
  busy: boolean;
  /** Replace the code; left out for those who may not. */
  onRotate?: () => void;
  /** Print on the branch's receipt printer; left out when it has none. */
  onPrintReceipt?: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const src = useQrImage(token && qrOrderUrl(window.location.origin, token));
  return (
    <>
      <div className="grid place-items-center gap-3">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- generated data URL
          <img src={src} alt={`QR สั่งอาหาร${title}`} className="h-64 w-64" />
        ) : token ? (
          <div className="h-64 w-64 animate-pulse rounded-lg bg-stone-100" />
        ) : (
          <p className="py-8 text-center text-stone-600">รอบนี้ยังไม่มี QR กด “สร้าง QR ใหม่”</p>
        )}
        <p className="text-center text-sm text-stone-500">{note}</p>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {onPrintReceipt && (
          <Button className="sm:col-span-2" disabled={busy || !token} onClick={onPrintReceipt}><Icon name="printer" size={16} />พิมพ์ที่เครื่องพิมพ์ใบเสร็จ</Button>
        )}
        <Button variant="secondary" disabled={!src} onClick={() => src && void printQrLabels([{ imageSrc: src, title, subtitle: printTitle }], "roll")}>
          พิมพ์จากเครื่องนี้
        </Button>
        {onRotate && (confirming ? (
          <Button variant="danger" disabled={busy} onClick={() => { onRotate(); setConfirming(false); }}>{rotateLabel}</Button>
        ) : (
          <Button variant="ghost" onClick={() => setConfirming(true)}>สร้าง QR ใหม่</Button>
        ))}
      </div>
    </>
  );
}
