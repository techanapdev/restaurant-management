"use client";
import { CopyLink } from "@/components/copy-link";
import { Button, ErrorNotice, LinkButton, Panel, Switch, useConfirm } from "@/components/ui";
import { useQrImage } from "@/hooks/use-qr-image";
import { useSave } from "@/hooks/use-save";
import * as pickupApi from "./api-client";
import type { PickupSettings } from "./schema";

/** Branch settings: numbers on or off, and the customer screen's link. */
export function PickupSettingsScreen({ branchId, settings }: { branchId: string; settings: PickupSettings }) {
  const { save, busy, error } = useSave();
  const confirm = useConfirm();
  const path = settings.enabled && settings.token ? `/queue/${settings.token}` : null;
  const qr = useQrImage(path && typeof window !== "undefined" ? new URL(path, window.location.origin).toString() : null);

  async function replace() {
    const ok = await confirm({
      title: "เปลี่ยนลิงก์จอเรียกคิว", confirmLabel: "เปลี่ยนลิงก์",
      description: "จอที่เปิดอยู่จะหยุดทำงานทันที ต้องเปิดด้วยลิงก์ใหม่ทุกเครื่อง",
    });
    if (ok) await save("เปลี่ยนลิงก์แล้ว", () => pickupApi.replaceDisplayLink(branchId));
  }

  return (
    <div className="max-w-3xl space-y-4">
      {error && <ErrorNotice message={error} />}
      <Panel title="เลขคิวรับอาหาร" description="สำหรับร้านที่ลูกค้าสั่งและมารับเองที่เคาน์เตอร์">
        <Switch className="min-h-11" label="ให้เลขคิวกับออร์เดอร์หน้าเคาน์เตอร์" checked={settings.enabled} disabled={busy}
          onChange={(enabled) => void save(enabled ? "เปิดเลขคิวแล้ว" : "ปิดเลขคิวแล้ว", () => pickupApi.savePickupSettings(branchId, { enabled }))} />
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-stone-600">
          <li>ออร์เดอร์ทานที่ร้านและกลับบ้านที่ไม่ผูกโต๊ะได้เลขเริ่มจาก 001 ใหม่ทุกวัน เลขขึ้นบนใบครัวและใบเสร็จ</li>
          <li>ครัวกดเสร็จครบทุกจานแล้วเลขขึ้นจอพร้อมเสียง ร้านที่ใช้ใบครัวกดเรียกจาก POS ปุ่ม “คิวรับอาหาร”</li>
          <li>ออร์เดอร์ที่รับตอนเน็ตหลุดยังไม่มีเลข ให้เรียกด้วยรหัส # 4 ตัวของออร์เดอร์</li>
        </ul>
      </Panel>

      {path && (
        <Panel title="จอเรียกคิวสำหรับลูกค้า" description="เปิดลิงก์นี้บนแท็บเล็ต คอมพิวเตอร์ หรือทีวีที่มีเบราว์เซอร์ จอแสดงเฉพาะเลขคิว ไม่ต้องล็อกอิน">
          <div className="flex flex-wrap items-start gap-6">
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL */}
            {qr && <img src={qr} alt="QR เปิดจอเรียกคิว" width={160} height={160} className="size-40 rounded-lg border border-stone-200" />}
            <div className="min-w-0 flex-1 basis-64 space-y-3">
              <CopyLink path={path} />
              <p className="text-sm text-stone-600">เปิดแล้วแตะ “เปิดเสียงและแสดงเต็มจอ” หนึ่งครั้ง เบราว์เซอร์ไม่ให้เล่นเสียงก่อนมีคนแตะ ถ้าโหลดหน้าใหม่ต้องแตะอีกครั้ง</p>
              <div className="flex flex-wrap gap-2">
                <LinkButton href={path} target="_blank" variant="primary">เปิดจอเรียกคิว</LinkButton>
                <Button variant="secondary" disabled={busy} onClick={() => void replace()}>เปลี่ยนลิงก์</Button>
              </div>
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}
