"use client";
import { useState } from "react";
import { guessBranch, optionsText, parseOptions } from "@rm/platform/imports";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import type { Branch, ImportMapping, ImportPreview } from "../schema";
import { PAYMENTS } from "./labels";

/** What only a person knows: which branch a store is, what a payment name means, and options the export leaves out. */
export function ChoicesForm({ missing, mapping, branches, busy, onSave }: {
  missing: ImportPreview["missing"];
  mapping: ImportMapping;
  branches: Branch[];
  busy: boolean;
  onSave: (mapping: ImportMapping) => void;
}) {
  const stores = [...new Set([...Object.keys(mapping.branches ?? {}), ...(missing.branches ?? [])])];
  const payments = [...new Set([...Object.keys(mapping.payments ?? {}), ...(missing.payments ?? [])])];
  const sets = [...new Set([...Object.keys(mapping.modifiers ?? {}), ...(missing.modifiers ?? [])])];
  const [branch, setBranch] = useState<Record<string, string>>(() =>
    Object.fromEntries(stores.map((s) => [s, mapping.branches?.[s] ?? guessBranch(s, branches)])));
  const [payment, setPayment] = useState<Record<string, string>>(() => Object.fromEntries(payments.map((p) => [p, mapping.payments?.[p] ?? ""])));
  const [options, setOptions] = useState<Record<string, { text: string; max: string }>>(() =>
    Object.fromEntries(sets.map((s) => [s, { text: optionsText(mapping.modifiers?.[s]?.options ?? []), max: String(mapping.modifiers?.[s]?.max ?? 1) }])));

  const parsed = Object.fromEntries(sets.map((s) => [s, parseOptions(options[s]!.text)]));
  const badMax = (s: string) => !/^([1-9]|1\d|20)$/.test(options[s]!.max);
  const ready = stores.every((s) => branch[s]) && sets.every((s) => parsed[s]!.ok && !badMax(s));

  function save() {
    onSave({
      ...mapping,
      branches: branch,
      payments: Object.fromEntries(Object.entries(payment).filter(([, v]) => v)),
      modifiers: Object.fromEntries(sets.flatMap((s) => {
        const p = parsed[s]!;
        return p.ok && p.options.length > 0 ? [[s, { min: 0, max: Number(options[s]!.max), options: p.options }]] : [];
      })),
    });
  }

  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (ready) save(); }}>
      {stores.length > 0 && (
        <fieldset>
          <legend className="mb-2 font-medium text-stone-900">ร้านในไฟล์คือสาขาไหน</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {stores.map((s) => (
              <Field key={s} label={s}>
                <Select options={[{ value: "", label: "เลือกสาขา" }, ...branches.map((b) => ({ value: b.code, label: b.name })), { value: "-", label: "ไม่ย้ายสาขานี้" }]}
                  value={branch[s]} disabled={busy} onChange={(e) => setBranch((all) => ({ ...all, [s]: e.target.value }))} />
              </Field>
            ))}
          </div>
        </fieldset>
      )}
      {payments.length > 0 && (
        <fieldset>
          <legend className="mb-2 font-medium text-stone-900">วิธีชำระเงินที่เราไม่รู้จัก</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {payments.map((p) => (
              <Field key={p} label={p || "(ว่าง)"}>
                <Select options={[{ value: "", label: "ไม่ระบุ (เก็บเป็น อื่น ๆ)" }, ...PAYMENTS]} value={payment[p]} disabled={busy}
                  onChange={(e) => setPayment((all) => ({ ...all, [p]: e.target.value }))} />
              </Field>
            ))}
          </div>
        </fieldset>
      )}
      {sets.length > 0 && (
        <fieldset>
          <legend className="font-medium text-stone-900">ตัวเลือกเสริมที่ไฟล์บอกแค่ชื่อชุด</legend>
          <p className="mb-2 mt-1 text-sm text-stone-600">พิมพ์บรรทัดละตัวเลือก ตามด้วยราคาเพิ่ม เช่น “ไข่ดาว, 10” เว้นว่างไว้ถ้ายังไม่มี แล้วค่อยเพิ่มเองทีหลัง</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {sets.map((s) => {
              const p = parsed[s]!;
              return (
                <div key={s} className="space-y-2">
                  <Field label={s} error={p.ok ? null : `บรรทัดที่ ${p.line} อ่านไม่ได้`}>
                    <TextareaField value={options[s]!.text} disabled={busy} onText={(text) => setOptions((all) => ({ ...all, [s]: { ...all[s]!, text } }))} />
                  </Field>
                  <Field label="เลือกได้สูงสุด" error={badMax(s) ? "1 ถึง 20" : null} className="max-w-32">
                    <Input inputMode="numeric" value={options[s]!.max} disabled={busy} onChange={(e) => setOptions((all) => ({ ...all, [s]: { ...all[s]!, max: e.target.value } }))} />
                  </Field>
                </div>
              );
            })}
          </div>
        </fieldset>
      )}
      <Button type="submit" loading={busy} disabled={!ready}>บันทึกและตรวจข้อมูลใหม่</Button>
    </form>
  );
}

/** Field passes input props; a textarea takes the ones that matter. */
function TextareaField({ onText, ...props }: { value: string; disabled: boolean; onText: (text: string) => void; id?: string }) {
  return <Textarea rows={4} {...props} onChange={(e) => onText(e.target.value)} />;
}
