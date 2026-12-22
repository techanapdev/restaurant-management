"use client";
import { useState } from "react";
import { Button, Dialog, Field, Input, Textarea } from "@/components/ui";

export interface BranchFormValues {
  name: string;
  code: string;
  address: string;
}

/**
 * Add a branch (name, optional code, address) or edit one (name, address).
 * Mount it only while open so each opening starts from `initial`.
 */
export function BranchFormDialog({ mode, initial, busy, onSubmit, onClose }: {
  mode: "create" | "edit";
  initial?: { name: string; code?: string; address: string | null };
  busy: boolean;
  onSubmit: (values: BranchFormValues) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [code, setCode] = useState(initial?.code ?? "");
  const [address, setAddress] = useState(initial?.address ?? "");
  // Mirrors the API schema (the server checks again); kept here so the button can say no early.
  const codeError = code !== "" && !/^[A-Za-z0-9_-]{1,20}$/.test(code) ? "รหัสสาขาใช้ได้เฉพาะ A-Z 0-9 - _ ไม่เกิน 20 ตัว" : null;
  const valid = name.trim() !== "" && name.trim().length <= 80 && address.trim().length <= 300 && (mode === "edit" || codeError === null);

  return (
    <Dialog
      open
      title={mode === "create" ? "เพิ่มสาขา" : `แก้ไข ${initial?.name ?? "สาขา"}`}
      description={mode === "create" ? "สาขาใหม่ใช้เมนู ภาษี/ค่าบริการ และจุดส่งครัวเหมือนสาขาแรก ตั้งโต๊ะ บัญชีรับเงิน และเครื่องพิมพ์ทีหลังได้" : undefined}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>ยกเลิก</Button>
          <Button type="submit" form="branch-form" loading={busy} disabled={!valid}>
            {mode === "create" ? "เพิ่มสาขา" : "บันทึก"}
          </Button>
        </>
      }
    >
      <form
        id="branch-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSubmit({ name: name.trim(), code: code.trim().toUpperCase(), address: address.trim() });
        }}
      >
        <Field label="ชื่อสาขา">
          <Input required maxLength={80} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น สาขาสยาม" />
        </Field>
        {mode === "create" && (
          <Field label="รหัสสาขา (ไม่บังคับ)" hint="ใช้ในรายงานและการนำเข้าข้อมูล เว้นว่างไว้ ระบบตั้งให้" error={codeError}>
            <Input maxLength={20} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="เช่น SIAM"
              className="uppercase" autoCapitalize="characters" autoCorrect="off" spellCheck={false} />
          </Field>
        )}
        <Field label="ที่อยู่ (ไม่บังคับ)">
          <Textarea rows={2} maxLength={300} value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  );
}
