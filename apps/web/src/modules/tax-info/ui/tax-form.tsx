"use client";
import Link from "next/link";
import { Button, ErrorNotice, Field, Input, Panel, useConfirm } from "@/components/ui";
import { num } from "@/lib/format";
import { useTaxForm } from "../hooks/use-tax-form";
import type { TaxInfo, TaxInfoBody } from "../schema";
import { BranchTaxFields } from "./branch-tax-fields";
import { Choice } from "./choice";
import { MissingNotice } from "./missing-notice";

export function TaxForm({ tenantId, info, error, busy, onSave, onRefresh }: {
  tenantId: string;
  info: TaxInfo;
  error: string | null;
  busy: boolean;
  onSave: (body: TaxInfoBody) => void;
  onRefresh: () => void;
}) {
  const { draft, set, setBranch, taxIdError, codeError, valid, vatChanges, body } = useTaxForm(info);
  const confirm = useConfirm();
  const readOnly = !info.canEdit;
  const blocked = vatChanges && info.openBills > 0;
  const codeOf = (b: (typeof draft.branches)[number]) => (b.headOffice === null ? "" : b.headOffice ? "00000" : b.code);

  async function submit() {
    if (vatChanges) {
      const ok = await confirm({
        title: draft.registered ? "เริ่มคิด VAT ในบิลใหม่?" : "หยุดคิด VAT ในบิลใหม่?",
        description: draft.registered
          ? "สาขาที่ตั้งไว้ว่าไม่คิด VAT จะคิด VAT แบบรวมในราคาเมนู บิลที่ปิดแล้วไม่เปลี่ยน"
          : "ทุกสาขาจะไม่คิด VAT และออกใบกำกับภาษีให้บิลใหม่ไม่ได้ บิลที่ปิดแล้วไม่เปลี่ยน",
        confirmLabel: "บันทึก",
      });
      if (!ok) return;
    }
    onSave(body());
  }

  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); if (valid && !blocked && !readOnly) void submit(); }}>
      <MissingNotice info={info} />
      {readOnly && <p className="text-sm text-stone-600">เจ้าของร้านเป็นคนแก้ข้อมูลในหน้านี้</p>}

      <Panel title="ภาษีมูลค่าเพิ่ม (VAT)" description="มีผลกับบิลใหม่เท่านั้น บิลที่ปิดแล้วและใบกำกับภาษีที่ออกแล้วไม่ถูกคำนวณใหม่">
        <div role="radiogroup" aria-label="ร้านจด VAT หรือไม่" className="grid gap-3 sm:grid-cols-2">
          <Choice name="vat" label="จด VAT แล้ว" hint="คิด VAT และออกใบกำกับภาษีได้" checked={draft.registered === true} disabled={readOnly} onSelect={() => set({ registered: true })} />
          <Choice name="vat" label="ไม่ได้จด VAT" hint="ทุกสาขาไม่คิด VAT ในบิล" checked={draft.registered === false} disabled={readOnly} onSelect={() => set({ registered: false })} />
        </div>
        {blocked && (
          <div role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
            <p>ยังมีบิลที่ยังไม่ปิด {num(info.openBills)} บิล ({info.branches.filter((b) => b.openBills > 0).map((b) => b.name).join(", ") || "สาขาที่ปิดใช้งาน"}) ปิดบิลให้หมดก่อนเปลี่ยนเรื่อง VAT</p>
            <Button size="sm" variant="secondary" className="mt-2" disabled={busy} onClick={onRefresh}>ตรวจอีกครั้ง</Button>
          </div>
        )}
        {info.vatRegistered && (
          <p className="mt-4 text-sm text-stone-600">
            แต่ละสาขาตั้งได้ว่าราคาเมนูรวม VAT แล้วหรือบวกเพิ่ม:{" "}
            {info.branches.map((b, i) => (
              <span key={b.id}>{i > 0 && ", "}<Link href={`/t/${tenantId}/b/${b.id}/billing`} className="underline underline-offset-2">{b.name}</Link></span>
            ))}
          </p>
        )}
      </Panel>

      <Panel title="ผู้ออกใบกำกับภาษี" description="แก้แล้วใช้กับใบที่ออกใหม่ ใบที่ออกไปแล้วคงข้อมูลเดิม">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="ชื่อที่จดทะเบียน">
            <Input value={draft.legalName} maxLength={200} disabled={readOnly} placeholder="เช่น บริษัท ตัวอย่าง จำกัด" onChange={(e) => set({ legalName: e.target.value })} />
          </Field>
          <Field label="เลขประจำตัวผู้เสียภาษี (13 หลัก)" error={taxIdError}>
            <Input inputMode="numeric" value={draft.taxId} disabled={readOnly} className="tabular-nums"
              onChange={(e) => set({ taxId: e.target.value.replace(/\D/g, "").slice(0, 13) })} />
          </Field>
        </div>
      </Panel>

      <Panel title="สาขา" description="ข้อมูลของแต่ละสาขาในใบกำกับภาษี">
        {draft.branches.map((b) => (
          <BranchTaxFields key={b.id} branch={b} codeError={codeError(b)} disabled={readOnly} onChange={(patch) => setBranch(b.id, patch)}
            sameCodeAs={codeOf(b) === "" ? null : (draft.branches.find((o) => o.id !== b.id && codeOf(o) === codeOf(b))?.name ?? null)} />
        ))}
      </Panel>

      {error && <ErrorNotice message={error} />}
      {!readOnly && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {!valid && <p className="text-sm text-stone-600">{draft.registered === null ? "เลือกว่าร้านจด VAT หรือไม่" : "กรอกชื่อ เลขผู้เสียภาษี และเลขที่สาขาให้ถูกต้องก่อน"}</p>}
          <Button type="submit" size="lg" loading={busy} disabled={!valid || blocked}>บันทึก</Button>
        </div>
      )}
    </form>
  );
}
