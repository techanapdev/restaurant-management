"use client";
import { useState } from "react";
import Link from "next/link";
import { Button, Panel, Switch } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { QrMode, QrSettingsBody } from "../schema";

const KINDS: Array<{ value: QrMode; label: string; detail: string }> = [
  { value: "table", label: "สติกเกอร์ประจำโต๊ะ", detail: "ติดไว้ที่โต๊ะครั้งเดียว ลูกค้าสแกนสั่งได้เมื่อพนักงานเปิดโต๊ะแล้ว" },
  { value: "session", label: "QR ใหม่ทุกครั้งที่เปิดโต๊ะ", detail: "ให้ลูกค้าสแกนจากหน้าจอหรือใบที่พิมพ์ ปิดโต๊ะแล้วใช้ไม่ได้อีก รูปเก่าจึงสั่งไม่ได้" },
];

export function QrSettingsForm({ initial, canPrint, printersHref, saving, onSave }: {
  initial: QrSettingsBody;
  canPrint: boolean;
  printersHref: string;
  saving: boolean;
  onSave: (body: QrSettingsBody) => void;
}) {
  const [form, setForm] = useState(initial);
  const set = (patch: Partial<QrSettingsBody>) => setForm((f) => ({ ...f, ...patch }));
  const changed = JSON.stringify(form) !== JSON.stringify(initial);

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
      <Panel title="สั่งอาหารผ่าน QR" description="ปิดแล้วลูกค้าสแกนดูเมนูได้ แต่สั่งเองไม่ได้">
        <Switch className="min-h-11" label="ให้ลูกค้าสั่งอาหารเองผ่าน QR" checked={form.enabled} onChange={(enabled) => set({ enabled })} />
      </Panel>

      {form.enabled && (
        <Panel title="แบบของ QR">
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="sr-only">แบบของ QR</legend>
            {KINDS.map((k) => (
              <label key={k.value} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3",
                form.mode === k.value ? "border-brand-600 bg-brand-50" : "border-stone-200")}>
                <input type="radio" name="qr-mode" className="mt-0.5 size-5 shrink-0 accent-brand-700" checked={form.mode === k.value} onChange={() => set({ mode: k.value })} />
                <span>
                  <span className="block font-medium">{k.label}</span>
                  <span className="mt-1 block text-sm text-stone-600">{k.detail}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <div className="mt-4 space-y-2 border-t border-stone-200 pt-4">
            {form.mode === "table" ? (
              <>
                <Switch className="min-h-11" label="ออร์เดอร์แรกของแต่ละรอบต้องให้พนักงานกดรับก่อน" checked={form.confirmFirst} onChange={(confirmFirst) => set({ confirmFirst })} />
                <p className="text-sm text-stone-600">
                  กันคนที่ถ่ายรูปสติกเกอร์ไว้สั่งจากนอกร้าน ออร์เดอร์แรกจะเตือนพร้อมเสียงที่ผังโต๊ะและ POS และเตือนดังขึ้นเมื่อรอเกิน 1 นาที ยังไม่เข้าครัวและไม่คิดเงินจนกว่าจะกดรับ
                  หลังจากนั้นโต๊ะเดิมสั่งเข้าครัวได้เลย ถ้าปิดโต๊ะก่อนกดรับ ออร์เดอร์นั้นจะถูกยกเลิก
                </p>
              </>
            ) : (
              <>
                <Switch className="min-h-11" label="พิมพ์ QR ที่เครื่องพิมพ์ใบเสร็จทันทีที่เปิดโต๊ะ" checked={form.autoPrint} onChange={(autoPrint) => set({ autoPrint })} />
                {canPrint ? (
                  <p className="text-sm text-stone-600">ปิดไว้ก็ยังแสดงหรือพิมพ์เองได้ที่ผังโต๊ะ เมนู “QR สั่งอาหาร”</p>
                ) : (
                  <p className="text-sm text-amber-800">
                    สาขานี้ยังไม่มีเครื่องพิมพ์ใบเสร็จที่ต่อผ่านตัวเชื่อม จึงยังพิมพ์อัตโนมัติไม่ได้ ตั้งได้ที่{" "}
                    <Link href={printersHref} className="underline underline-offset-2">เครื่องพิมพ์</Link>
                  </p>
                )}
                {initial.mode === "table" && (
                  <p className="text-sm text-amber-800">เมื่อบันทึก สติกเกอร์ที่ติดโต๊ะอยู่จะดูเมนูได้อย่างเดียว เปลี่ยนกลับมาเมื่อไรก็สั่งได้เหมือนเดิม</p>
                )}
              </>
            )}
          </div>
        </Panel>
      )}

      <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={!changed} loading={saving}>บันทึก</Button>
    </form>
  );
}
