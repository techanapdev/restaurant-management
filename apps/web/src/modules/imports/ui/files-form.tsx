"use client";
import { useState } from "react";
import { checkImportFile, IMPORT_SLOTS, type ImportSource } from "@rm/platform/imports";
import { Button, Field } from "@/components/ui";

export interface Picked { slot: string; file: File; type: string; contentType: string }

/** Pick the files. Nothing is sent until the button is pressed. */
export function FilesForm({ source, busy, onUpload, onCancel }: {
  source: ImportSource;
  busy: boolean;
  onUpload: (files: Picked[]) => void;
  /** Keep the files already there. */
  onCancel?: () => void;
}) {
  const [picked, setPicked] = useState<Record<string, Picked>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const slots = IMPORT_SLOTS[source];
  const chosen = slots.flatMap((s) => picked[s.name] ?? []);

  function pick(slot: (typeof slots)[number], file: File | undefined) {
    const check = file && checkImportFile(file, slot.types);
    setErrors((e) => ({ ...e, [slot.name]: check && !check.ok ? check.reason : "" }));
    setPicked((all) => {
      const next = { ...all };
      if (file && check?.ok) next[slot.name] = { slot: slot.name, file, type: check.type, contentType: check.contentType };
      else delete next[slot.name];
      return next;
    });
  }

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onUpload(chosen); }}>
      {source === "template-v1" && (
        <p className="text-sm text-stone-600">
          ยังไม่มีไฟล์? <a href="/import-template.xlsx" download className="font-medium text-brand-800 underline underline-offset-2">ดาวน์โหลดเทมเพลต</a> แล้วกรอกตั้งแต่แถวที่ 3 เว้นชีตที่ไม่มีข้อมูลไว้ได้
        </p>
      )}
      {source === "mapped-v1" && (
        <p className="text-sm text-stone-600">
          ร้านยังไม่มีไฟล์เมนู? ส่ง <a href="/menu-template.xlsx" download className="font-medium text-brand-800 underline underline-offset-2">แบบฟอร์มเมนูหน้าเดียว</a> ให้ร้านกรอก หนึ่งแถวต่อหนึ่งเมนู ไม่ต้องใส่รหัส
        </p>
      )}
      {source === "loyverse" && <p className="text-sm text-stone-600">ใส่เท่าที่มี ถ้าจะย้ายประวัติการขายให้ใส่ทั้งไฟล์บิลและรายการในบิล</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {slots.map((s) => (
          <Field key={s.name} label={s.label} error={errors[s.name]} hint={s.types.map((t) => `.${t}`).join(" หรือ ") + " ไม่เกิน 20 MB"}>
            <input type="file" accept={s.types.map((t) => `.${t}`).join(",")} disabled={busy} onChange={(e) => pick(s, e.target.files?.[0])}
              className="block min-h-11 w-full cursor-pointer rounded-lg border border-stone-300 bg-white text-sm text-stone-700 file:mr-3 file:min-h-11 file:cursor-pointer file:border-0 file:border-r file:border-stone-300 file:bg-stone-50 file:px-4 file:font-medium" />
          </Field>
        ))}
      </div>
      <p className="text-sm text-stone-600">ไฟล์เก็บแบบส่วนตัว เปิดได้เฉพาะคุณ และถูกลบเมื่อปิดงานนี้ หรือเมื่อไม่มีใครทำต่อเกิน 7 วัน</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy} disabled={chosen.length === 0}>อัปโหลด</Button>
        {onCancel && <Button variant="ghost" onClick={onCancel} disabled={busy}>ใช้ไฟล์เดิม</Button>}
      </div>
    </form>
  );
}
