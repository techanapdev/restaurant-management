"use client";
import { useState } from "react";
import { PLAN_FEATURES } from "@rm/platform/billing";
import { Button, ErrorNotice, Field, Input } from "@/components/ui";
import type { AdminPlan, PlanBody } from "../schema";
import { addonPriceLine } from "../format";
import { amountOf, textOf } from "./amount";

const check = "flex min-h-11 items-center gap-3 text-sm text-stone-800";
const box = "size-5 shrink-0 accent-brand-700";

/** Everything a plan is. Keeps what was typed when saving fails. */
export function PlanForm({ plan, busy, error, onSave }: { plan: AdminPlan | null; busy: boolean; error: string | null; onSave: (body: PlanBody) => void }) {
  const [name, setName] = useState(plan?.name ?? "");
  const [branches, setBranches] = useState(textOf(plan?.branches ?? 1));
  const [perBranch, setPerBranch] = useState(plan?.perBranch ?? true);
  const [minBranches, setMinBranches] = useState(textOf(plan?.minBranches ?? 1));
  const [monthly, setMonthly] = useState(textOf(plan?.monthly));
  const [yearly, setYearly] = useState(textOf(plan?.yearly));
  const [features, setFeatures] = useState<PlanBody["features"]>(
    () => plan?.features ?? (Object.fromEntries(PLAN_FEATURES.map((f) => [f.key, !f.addon])) as PlanBody["features"]),
  );
  const [published, setPublished] = useState(plan?.published ?? true);
  const unit = perBranch ? "ต่อสาขา" : "";
  const feature = (f: (typeof PLAN_FEATURES)[number]) => (
    <label key={f.key} className={check}>
      <input type="checkbox" className={box} checked={features[f.key]} onChange={(e) => setFeatures({ ...features, [f.key]: e.target.checked })} />{f.label}
    </label>
  );
  return (
    <form className="space-y-5" onSubmit={(e) => {
      e.preventDefault();
      onSave({ name: name.trim(), branches: Number(branches), perBranch, minBranches: Number(minBranches), monthly: amountOf(monthly), yearly: amountOf(yearly), features, published });
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="ชื่อแพ็กเกจ" className="sm:col-span-2"><Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} autoComplete="off" /></Field>
        <Field label="จำนวนสาขาสูงสุด"><Input type="number" inputMode="numeric" min={1} max={500} required value={branches} onChange={(e) => setBranches(e.target.value)} /></Field>
        <Field label="จำนวนสาขาขั้นต่ำ" hint="ร้านที่มีน้อยกว่านี้จ่ายเท่าจำนวนนี้">
          <Input type="number" inputMode="numeric" min={1} max={500} required disabled={!perBranch} value={perBranch ? minBranches : "1"} onChange={(e) => setMinBranches(e.target.value)} />
        </Field>
        <label className={`${check} sm:col-span-2`}>
          <input type="checkbox" className={box} checked={perBranch} disabled={!!plan && plan.shops > 0} onChange={(e) => { setPerBranch(e.target.checked); if (!e.target.checked) setMinBranches("1"); }} />
          <span>คิดราคาต่อสาขา <span className="text-stone-500">{plan && plan.shops > 0 ? "(มีร้านใช้อยู่ เปลี่ยนไม่ได้)" : "(ไม่ติ๊ก = ราคาเดียวทั้งร้าน)"}</span></span>
        </label>
        <Field label={`ราคารายเดือน${unit} (บาท)`} hint="รวม VAT เว้นว่าง = ไม่ขายรายเดือน">
          <Input type="number" inputMode="decimal" min={1} step="0.01" value={monthly} onChange={(e) => setMonthly(e.target.value)} />
        </Field>
        <Field label={`ราคารายปี${unit} (บาท)`} hint="รวม VAT เว้นว่าง = ไม่ขายรายปี">
          <Input type="number" inputMode="decimal" min={1} step="0.01" value={yearly} onChange={(e) => setYearly(e.target.value)} />
        </Field>
      </div>
      <fieldset>
        <legend className="text-sm font-medium text-stone-700">ฟีเจอร์ที่รวม</legend>
        <p className="mt-0.5 text-xs text-stone-500">ขายหน้าร้าน ครัว โต๊ะ เมนู พนักงาน และรายงาน มีในทุกแพ็กเกจ</p>
        <div className="mt-1 grid gap-x-4 sm:grid-cols-2">
          {PLAN_FEATURES.filter((f) => !f.addon).map(feature)}
        </div>
        <p className="mt-3 text-sm font-medium text-stone-700">ส่วนเสริม</p>
        <p className="mt-0.5 text-xs text-stone-500">ปกติขายแยก ต่อสาขา (ต่อเดือน / ต่อปี): {addonPriceLine} เปิดให้เฉพาะบางร้านได้ที่หน้าร้านนั้น</p>
        <div className="mt-1 grid gap-x-4 sm:grid-cols-2">
          {PLAN_FEATURES.filter((f) => f.addon).map(feature)}
        </div>
      </fieldset>
      <label className={`${check} border-t border-stone-100 pt-3`}>
        <input type="checkbox" className={box} checked={published} onChange={(e) => setPublished(e.target.checked)} />
        <span>แสดงในหน้าราคาและหน้าสมัคร <span className="text-stone-500">(ปิดไว้สำหรับดีลเฉพาะร้าน)</span></span>
      </label>
      {plan && plan.shops > 0 && (
        <p className="rounded-lg bg-stone-50 p-3 text-sm text-stone-700">
          มี {plan.shops} ร้านใช้แพ็กเกจนี้ ร้านที่จ่ายแล้วใช้เงื่อนไขเดิมจนถึงรอบชำระถัดไป ถ้าขึ้นราคา รอบชำระภายใน 7 วันนี้ยังเป็นราคาเดิม
          และระบบแจ้งเจ้าของร้านที่ได้เงื่อนไขแย่ลงให้ทันที
        </p>
      )}
      {error && <ErrorNotice message={error} />}
      <Button type="submit" loading={busy} className="w-full">{plan ? "บันทึก" : "สร้างแพ็กเกจ"}</Button>
    </form>
  );
}
