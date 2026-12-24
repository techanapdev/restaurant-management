"use client";
import { useState } from "react";
import { Button, Dialog, ErrorNotice, Skeleton } from "@/components/ui";
import { useSessionQr } from "./hooks/use-session-qr";
import type { StickerTable } from "./schema";
import { QrCard } from "./ui/qr-card";

/** The ordering QR for a seated party: this visit's code, or its tables' stickers, as the branch chose. */
export function SessionQrDialog({ sessionId, label, tables, onRotateTable, tableBusy, onClose }: {
  sessionId: string;
  /** The party's tables, e.g. "A1+A2". */
  label: string;
  tables: StickerTable[];
  /** Replace a table's permanent code; left out for those who may not. */
  onRotateTable?: (table: StickerTable) => void;
  tableBusy: boolean;
  onClose: () => void;
}) {
  const { qr, error, busy, reload, rotate, print } = useSessionQr(sessionId);
  const [tableId, setTableId] = useState(tables[0]?.id);
  const table = tables.find((t) => t.id === tableId) ?? tables[0];

  return (
    <Dialog open title={`QR สั่งอาหาร · โต๊ะ ${qr?.mode === "table" ? (table?.label ?? label) : label}`} onClose={onClose}>
      {error && <div className="mb-3"><ErrorNotice message={error} onRetry={reload} /></div>}
      {!qr ? !error && <Skeleton className="mx-auto h-64 w-64" /> : (
        <>
          {!qr.enabled && (
            <p role="status" className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              สาขานี้ปิดการสั่งผ่าน QR อยู่ ลูกค้าสแกนแล้วดูเมนูได้อย่างเดียว
            </p>
          )}
          {qr.mode === "session" ? (
            <QrCard key={qr.token} token={qr.token} title={`โต๊ะ ${label}`} printTitle="สแกนเพื่อสั่งอาหาร ใช้ได้จนกว่าจะปิดโต๊ะ"
              note="QR ของรอบนี้ ใช้ได้จนกว่าจะปิดโต๊ะ ย้ายหรือรวมโต๊ะแล้วยังใช้ต่อได้"
              rotateLabel="ยืนยัน: QR เดิมของรอบนี้ใช้ไม่ได้" busy={busy} onRotate={rotate} onPrintReceipt={qr.canPrint ? print : undefined} />
          ) : table && (
            <>
              {tables.length > 1 && (
                <div className="mb-3 flex flex-wrap gap-2">
                  {tables.map((t) => (
                    <Button key={t.id} size="sm" variant={t.id === table.id ? "primary" : "secondary"} onClick={() => setTableId(t.id)}>{t.label}</Button>
                  ))}
                </div>
              )}
              <QrCard key={table.id} token={table.qrToken} title={`โต๊ะ ${table.label}`} printTitle="สแกนเพื่อสั่งอาหาร"
                note="QR ประจำโต๊ะ ลูกค้าสแกนเพื่อดูเมนูและสั่งอาหาร สั่งได้เฉพาะตอนที่โต๊ะเปิดอยู่"
                rotateLabel="ยืนยัน: สติกเกอร์เดิมใช้ไม่ได้" busy={tableBusy} onRotate={onRotateTable && (() => onRotateTable(table))} />
            </>
          )}
        </>
      )}
    </Dialog>
  );
}
