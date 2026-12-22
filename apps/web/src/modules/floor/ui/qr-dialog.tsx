"use client";
import { useState } from "react";
import { Button, Dialog } from "@/components/ui";
import { useQrImage } from "@/hooks/use-qr-image";
import { qrOrderUrl } from "../lib/qr-url";
import { printQrSticker } from "../lib/print-qr";
import type { FloorTable } from "../schema";

export interface QrDialogProps {
  tables: FloorTable[];
  origin: string;
  busy: boolean;
  onClose: () => void;
  onRotate: (table: FloorTable) => void;
}

/** Shows the ordering QR for the party's tables; staff can print or replace it. */
export function QrDialog({ tables, origin, busy, onClose, onRotate }: QrDialogProps) {
  const [tableId, setTableId] = useState(tables[0]?.id);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const table = tables.find((t) => t.id === tableId) ?? tables[0];
  const url = table ? qrOrderUrl(origin, table.qrToken) : null;
  const src = useQrImage(url);

  return (
    <Dialog open title={`QR สั่งอาหาร · โต๊ะ ${table?.label ?? ""}`} onClose={onClose}>
      {tables.length > 1 && (
        <div className="mb-3 flex gap-2">
          {tables.map((t) => (
            <Button key={t.id} size="sm" variant={t.id === table?.id ? "primary" : "secondary"} onClick={() => setTableId(t.id)}>
              {t.label}
            </Button>
          ))}
        </div>
      )}
      <div className="grid place-items-center gap-3">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- generated data URL
          <img src={src} alt={`QR สั่งอาหารโต๊ะ ${table?.label}`} className="h-64 w-64" />
        ) : (
          <div className="h-64 w-64 animate-pulse rounded-lg bg-stone-100" />
        )}
        <p className="text-center text-sm text-stone-500">ลูกค้าสแกนเพื่อดูเมนูและสั่งอาหาร สั่งได้เฉพาะตอนที่โต๊ะเปิดอยู่</p>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button
          variant="secondary"
          disabled={!src}
          onClick={() => src && table && printQrSticker({ imageSrc: src, title: `โต๊ะ ${table.label}`, subtitle: "สแกนเพื่อสั่งอาหาร" })}
        >
          พิมพ์สติกเกอร์
        </Button>
        {confirmRotate ? (
          <Button
            variant="danger"
            disabled={busy}
            onClick={() => {
              if (table) onRotate(table);
              setConfirmRotate(false);
            }}
          >
            ยืนยัน: QR เดิมใช้ไม่ได้
          </Button>
        ) : (
          <Button variant="ghost" onClick={() => setConfirmRotate(true)}>สร้าง QR ใหม่</Button>
        )}
      </div>
    </Dialog>
  );
}
