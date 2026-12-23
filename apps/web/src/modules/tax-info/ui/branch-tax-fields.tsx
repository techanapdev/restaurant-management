import { Field, Input, Textarea } from "@/components/ui";
import type { BranchDraft } from "../hooks/use-tax-form";
import { Choice } from "./choice";

/** Head office or a branch number, and the address printed on this branch's tax invoices. */
export function BranchTaxFields({ branch, codeError, sameCodeAs, disabled, onChange }: {
  branch: BranchDraft;
  codeError: string | null;
  /** Another branch with the same number, usually a typing mistake. */
  sameCodeAs: string | null;
  disabled: boolean;
  onChange: (patch: Partial<BranchDraft>) => void;
}) {
  const name = `office-${branch.id}`;
  return (
    <fieldset disabled={disabled} className="space-y-4 border-t border-stone-200 py-5 first:border-t-0 first:pt-0 last:pb-0">
      <legend className="float-left mb-3 w-full font-medium text-stone-900">{branch.name}</legend>
      <div className="clear-both grid gap-3 sm:grid-cols-2">
        <Choice name={name} label="สำนักงานใหญ่" checked={branch.headOffice === true} disabled={disabled} onSelect={() => onChange({ headOffice: true })} />
        <Choice name={name} label="สาขาที่" checked={branch.headOffice === false} disabled={disabled} onSelect={() => onChange({ headOffice: false })} />
      </div>
      {branch.headOffice === false && (
        <Field label="เลขที่สาขา (5 หลัก)" error={branch.code === "" ? null : codeError} hint="ตามที่จดทะเบียนไว้ เช่น 00001" className="sm:max-w-xs">
          <Input inputMode="numeric" placeholder="00001" className="tabular-nums" value={branch.code}
            onChange={(e) => onChange({ code: e.target.value.replace(/\D/g, "").slice(0, 5) })} />
        </Field>
      )}
      {sameCodeAs && <p className="text-sm text-amber-800">เลขซ้ำกับ{sameCodeAs} ตรวจสอบอีกครั้ง</p>}
      <Field label="ที่อยู่ในใบกำกับภาษี">
        <Textarea rows={3} maxLength={500} value={branch.address}
          onChange={(e) => onChange({ address: e.target.value })} />
      </Field>
    </fieldset>
  );
}
