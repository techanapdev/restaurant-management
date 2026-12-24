"use client";
import { useState } from "react";
import { groupByZone } from "@rm/restaurant";
import { Button, EmptyState, Field, Icon, LinkButton, Panel, Select, useToast } from "@/components/ui";
import { qrImage } from "@/lib/qr-image";
import { printQrLabels, type QrPaper } from "../lib/print-qr";
import { qrOrderUrl } from "../lib/qr-url";
import type { StickerTable } from "../schema";

const PAPERS: ReadonlyArray<{ value: QrPaper; label: string }> = [
  { value: "a4", label: "A4 หลายดวงต่อแผ่น" },
  { value: "roll", label: "ม้วน 80 มม. ดวงละใบ" },
];

/** Print the permanent stickers of every table, or of one zone, without opening the tables. */
export function StickerSheet({ tables, menuOnly, floorHref }: {
  tables: StickerTable[];
  /** Stickers do not take orders with the saved settings. */
  menuOnly: boolean;
  floorHref: string;
}) {
  const toast = useToast();
  const [zone, setZone] = useState("");
  const [paper, setPaper] = useState<QrPaper>("a4");
  const [busy, setBusy] = useState(false);
  const zones = groupByZone(tables);
  const chosen = zone === "" ? tables : (zones.find((z) => z.zone === zone)?.tables ?? []);

  async function print() {
    setBusy(true);
    try {
      const labels = await Promise.all(chosen.map(async (t) => ({
        imageSrc: await qrImage(qrOrderUrl(window.location.origin, t.qrToken)),
        title: `โต๊ะ ${t.label}`,
        subtitle: menuOnly ? "สแกนเพื่อดูเมนู" : "สแกนเพื่อสั่งอาหาร",
      })));
      await printQrLabels(labels, paper);
    } catch {
      toast.error("เตรียมสติกเกอร์ไม่สำเร็จ", "ลองอีกครั้ง");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="พิมพ์สติกเกอร์ประจำโต๊ะ"
      description={menuOnly ? "ตามการตั้งค่าที่บันทึกไว้ สติกเกอร์ใช้ดูเมนูได้อย่างเดียว" : "พิมพ์ได้ทุกโต๊ะพร้อมกันโดยไม่ต้องเปิดโต๊ะ เป็น QR เดิมที่ใช้อยู่ สติกเกอร์เก่ายังใช้ได้"}>
      {tables.length === 0 ? (
        <EmptyState icon="qr" title="ยังไม่มีโต๊ะในสาขานี้" action={<LinkButton href={floorHref}>ไปที่จัดผังโต๊ะ</LinkButton>} />
      ) : (
        <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <Field label="โต๊ะ">
            <Select value={zone} onChange={(e) => setZone(e.target.value)}
              options={[{ value: "", label: `ทุกโต๊ะ (${tables.length})` }, ...(zones.length > 1 ? zones.map((z) => ({ value: z.zone, label: `${z.zone} (${z.tables.length})` })) : [])]} />
          </Field>
          <Field label="กระดาษ">
            <Select<QrPaper> value={paper} options={PAPERS} onChange={(e) => setPaper(e.target.value as QrPaper)} />
          </Field>
          <Button variant="secondary" size="lg" loading={busy} onClick={() => void print()}><Icon name="printer" size={16} />พิมพ์ {chosen.length} ดวง</Button>
        </div>
      )}
    </Panel>
  );
}
