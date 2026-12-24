"use client";
import { useState } from "react";
import { Button, Dialog, ErrorNotice, Field, Input, Switch, useToast } from "@/components/ui";
import { saveWatch } from "./api-client";
import type { WatchBody } from "./schema";

const FIELDS: Array<{ key: Exclude<keyof WatchBody, "enabled">; label: string; hint?: string }> = [
  { key: "voidCount", label: "ยกเลิกครบกี่รายการ", hint: "ต่อคนต่อวัน" },
  { key: "voidAmount", label: "หรือยกเลิกรวมกี่บาท", hint: "ต่อคนต่อวัน" },
  { key: "discountAmount", label: "ให้ส่วนลดรวมกี่บาท", hint: "ต่อคนต่อวัน ไม่นับโปรโมชันและแต้ม" },
  { key: "cashDiff", label: "เงินในลิ้นชักขาดหรือเกินกี่บาท", hint: "ต่อการปิดลิ้นชัก" },
];

/** When to tell the managers. */
export function WatchSettingsDialog({ branchId, settings, onClose, onSaved }: {
  branchId: string;
  settings: WatchBody;
  onClose: () => void;
  onSaved: (next: WatchBody) => void;
}) {
  const [enabled, setEnabled] = useState(settings.enabled);
  const [text, setText] = useState(() => Object.fromEntries(FIELDS.map((f) => [f.key, String(settings[f.key])])) as Record<(typeof FIELDS)[number]["key"], string>);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const ok = FIELDS.every((f) => Number(text[f.key]) >= 1);

  async function save() {
    setBusy(true);
    setError(null);
    const n = (k: keyof typeof text) => Number(text[k]);
    try {
      onSaved(await saveWatch(branchId, { enabled, voidCount: n("voidCount"), voidAmount: n("voidAmount"), discountAmount: n("discountAmount"), cashDiff: n("cashDiff") }));
      toast.success("บันทึกแล้ว");
    } catch (err) {
      setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
      setBusy(false);
    }
  }

  return (
    <Dialog open title="แจ้งเตือนเมื่อไร" description="ใช้กับสาขานี้ คนที่ทำรายการจะไม่ได้รับแจ้งเรื่องของตัวเอง" onClose={onClose} footer={
      <>
        <Button variant="ghost" onClick={onClose}>ยกเลิก</Button>
        <Button type="submit" form="watch-settings" loading={busy} disabled={!ok}>บันทึก</Button>
      </>
    }>
      <form id="watch-settings" className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ok) void save(); }}>
        <Switch label="แจ้งเตือนเจ้าของและผู้จัดการ" checked={enabled} onChange={setEnabled} />
        {FIELDS.map((f) => (
          <Field key={f.key} label={f.label} hint={f.hint}>
            <Input inputMode="numeric" maxLength={7} disabled={!enabled} value={text[f.key]} onChange={(e) => setText({ ...text, [f.key]: e.target.value.replace(/\D/g, "") })} />
          </Field>
        ))}
        {error && <ErrorNotice message={error} />}
      </form>
    </Dialog>
  );
}
