"use client";
import { useState } from "react";
import { CopyLink } from "@/components/copy-link";
import { Badge, Button, ErrorNotice, Field, Input, LinkButton, Panel, Select, Switch, Textarea } from "@/components/ui";
import { WeekdayPicker } from "@/components/weekday-picker";
import { useQrImage } from "@/hooks/use-qr-image";
import { useSave } from "@/hooks/use-save";
import * as preorderApi from "./api-client";
import type { PreorderSettings } from "./constants";

type NumberKey = "leadMinutes" | "maxDaysAhead" | "deliveryFee" | "deliveryMin";

/** Branch settings: the link to share, and how the branch takes orders ahead. */
export function PreorderSettingsScreen({ branchId, settings }: { branchId: string; settings: PreorderSettings }) {
  const { save, busy, error } = useSave();
  const [f, setF] = useState(settings);
  const path = `/order/${branchId}`;
  const open = settings.pickup || settings.delivery;
  const qr = useQrImage(open && typeof window !== "undefined" ? new URL(path, window.location.origin).toString() : null);
  const set = <K extends keyof PreorderSettings>(k: K, v: PreorderSettings[K]) => setF((x) => ({ ...x, [k]: v }));
  const num = (k: NumberKey) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, Number(e.target.value));
  const badTimes = f.lastTime < f.openTime;

  return (
    <div className="space-y-6">
      <Panel title="ลิงก์สั่งล่วงหน้าของสาขา" description="แชร์ใน LINE OA โซเชียล Google Maps หรือพิมพ์ QR ติดหน้าร้าน สมาชิก LINE เห็นปุ่มนี้ในหน้าสมาชิกด้วย"
        action={<Badge tone={open ? "success" : "neutral"}>{open ? "เปิดรับอยู่" : "ปิดอยู่"}</Badge>}>
        <div className="flex flex-wrap items-start gap-6">
          {/* eslint-disable-next-line @next/next/no-img-element -- a data URL */}
          {qr && <img src={qr} alt="QR ลิงก์สั่งล่วงหน้า" width={144} height={144} className="size-36 rounded-lg border border-stone-200" />}
          <div className="min-w-0 flex-1 basis-64 space-y-3">
            <CopyLink path={path} />
            <p className="text-sm text-stone-600">
              {open ? "ออร์เดอร์ใหม่เตือนพร้อมเสียงที่หน้า POS และผังโต๊ะ พนักงานกดรับก่อนจึงเข้าครัว ถ้านัดรับทีหลัง ระบบเตือนอีกครั้งเมื่อถึงเวลาทำ"
                : "เปิดรับอย่างน้อยหนึ่งแบบด้านล่างแล้วบันทึก ลิงก์จึงจะสั่งได้"}
            </p>
            <LinkButton href={path} target="_blank" variant="secondary">เปิดดูหน้าลูกค้า</LinkButton>
          </div>
        </div>
      </Panel>

      <Panel title="วิธีรับออร์เดอร์" description="ลูกค้าชำระกับร้านตอนรับอาหาร ผ่านหน้าเก็บเงินเดิม">
        <form className="space-y-5" onSubmit={(e) => {
          e.preventDefault();
          if (badTimes) return;
          void save(f.pickup || f.delivery ? "บันทึกแล้ว ลูกค้าสั่งผ่านลิงก์ได้" : "บันทึกแล้ว ปิดรับออร์เดอร์ล่วงหน้า", () => preorderApi.saveSettings(branchId, f));
        }}>
          <div className="flex flex-col items-start gap-1">
            <Switch className="min-h-11" label="ลูกค้ามารับที่ร้าน" checked={f.pickup} onChange={(v) => set("pickup", v)} />
            <Switch className="min-h-11" label="ร้านไปส่งเอง" checked={f.delivery} onChange={(v) => set("delivery", v)} />
          </div>
          {f.delivery && (
            <div className="grid gap-4 border-l-2 border-stone-200 pl-4 sm:grid-cols-2">
              <Field label="ค่าส่ง (บาท)" hint="0 คือส่งฟรี รวมอยู่ในบิลให้อัตโนมัติ"><Input type="number" inputMode="decimal" min={0} max={10000} step="0.01" value={f.deliveryFee} onChange={num("deliveryFee")} /></Field>
              <Field label="ยอดอาหารขั้นต่ำ (บาท)"><Input type="number" inputMode="decimal" min={0} max={100000} step="0.01" value={f.deliveryMin} onChange={num("deliveryMin")} /></Field>
              <Field className="sm:col-span-2" label="พื้นที่ส่ง" hint="ลูกค้าเห็นก่อนสั่ง เช่น “ไม่เกิน 5 กม. จากร้าน” ระบบไม่ได้วัดระยะให้ ถ้าไกลเกินกดไม่รับได้">
                <Input maxLength={200} value={f.deliveryArea ?? ""} onChange={(e) => set("deliveryArea", e.target.value || null)} />
              </Field>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="รับได้ตั้งแต่"><Input type="time" value={f.openTime} onChange={(e) => set("openTime", e.target.value)} required /></Field>
            <Field label="ถึง" error={badTimes ? "ต้องไม่ก่อนเวลาแรก" : undefined}><Input type="time" value={f.lastTime} onChange={(e) => set("lastTime", e.target.value)} required /></Field>
            <Field label="ให้เลือกเวลาทุก ๆ">
              <Select value={String(f.slotMinutes)} onChange={(e) => set("slotMinutes", Number(e.target.value) as PreorderSettings["slotMinutes"])}
                options={[{ value: "10", label: "10 นาที" }, { value: "15", label: "15 นาที" }, { value: "30", label: "30 นาที" }, { value: "60", label: "1 ชั่วโมง" }]} />
            </Field>
          </div>
          <WeekdayPicker label="วันที่รับ" value={f.days} onChange={(days) => set("days", days)} />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="ใช้เวลาเตรียม (นาที)" hint="เวลาเร็วสุดที่ลูกค้าเลือกได้"><Input type="number" inputMode="numeric" min={5} max={1440} step={1} value={f.leadMinutes} onChange={num("leadMinutes")} /></Field>
            <Field label="สั่งล่วงหน้าได้กี่วัน" hint="0 คือวันนี้เท่านั้น"><Input type="number" inputMode="numeric" min={0} max={14} step={1} value={f.maxDaysAhead} onChange={num("maxDaysAhead")} /></Field>
            <Field label="รับได้กี่ออร์เดอร์ต่อเวลา" hint="เว้นว่างคือไม่จำกัด">
              <Input type="number" inputMode="numeric" min={1} max={200} step={1} value={f.maxPerSlot ?? ""} onChange={(e) => set("maxPerSlot", e.target.value === "" ? null : Number(e.target.value))} />
            </Field>
          </div>
          <Field label="ข้อความถึงลูกค้า (ไม่บังคับ)"><Textarea rows={2} maxLength={300} value={f.note ?? ""} onChange={(e) => set("note", e.target.value || null)} /></Field>
          {error && <ErrorNotice message={error} />}
          <div className="flex justify-end"><Button type="submit" loading={busy} disabled={badTimes || f.days.length === 0}>บันทึก</Button></div>
        </form>
      </Panel>
    </div>
  );
}
