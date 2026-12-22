"use client";
import Link from "next/link";
import { useActionState } from "react";
import { Button, ErrorNotice, Field, Icon, Input, Select } from "@/components/ui";
import { SIGNUP_NOTICE, type PlanOption, type ShopTypeOption, type SignupState } from "../constants";

type Action = (prev: SignupState, form: FormData) => Promise<SignupState>;

interface Props {
  action: Action;
  shopTypes: readonly ShopTypeOption[];
  plans: readonly PlanOption[];
  /** Prefilled values (the plan picked on the landing page, or a saved draft). */
  initial?: SignupState["values"];
  /** With account fields (email, password, consent) or only the shop. */
  withAccount: boolean;
}

/**
 * Self sign-up: the account and the shop on one form, or only the shop after the
 * email was confirmed. Keeps what was typed (except the password) when it fails.
 */
export function SignupForm({ action, shopTypes, plans, initial, withAccount }: Props) {
  const [state, formAction, pending] = useActionState(action, { values: initial });
  if (state.sentTo) return <CheckEmail email={state.sentTo} />;

  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  // A new key after each failed submit re-applies the kept values to the inputs.
  const key = JSON.stringify(v) + JSON.stringify(e) + (state.error ?? "");

  return (
    <form key={key} action={formAction} className="space-y-5" noValidate>
      {withAccount && (
        <fieldset className="space-y-4">
          <legend className="mb-3 text-sm font-semibold text-stone-900">บัญชีเจ้าของร้าน</legend>
          <Field label="อีเมล" error={e.email}>
            <Input name="email" type="email" autoComplete="email" defaultValue={v.email} required maxLength={200} placeholder="you@example.com" />
          </Field>
          <Field label="ตั้งรหัสผ่าน" hint="อย่างน้อย 12 ตัว ใช้เป็นวลีที่จำง่ายก็ได้" error={e.password}>
            <Input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={72} />
          </Field>
        </fieldset>
      )}

      <fieldset className="space-y-4">
        {withAccount && <legend className="mb-3 text-sm font-semibold text-stone-900">ร้านของคุณ</legend>}
        <Field label="ชื่อร้าน" error={e.shopName}>
          <Input name="shopName" autoComplete="organization" defaultValue={v.shopName} required maxLength={80} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="ประเภทร้าน" hint="ระบบเตรียมหมวดเมนูและจุดครัวให้ตามประเภท" error={e.businessType}>
            <Select name="businessType" defaultValue={v.businessType || shopTypes[0]?.value} options={shopTypes} />
          </Field>
          <Field label="แพ็กเกจ" hint="เปลี่ยนได้ก่อนชำระเงิน" error={e.planKey}>
            <Select
              name="planKey"
              defaultValue={v.planKey || plans[0]?.key}
              options={plans.map((p) => ({ value: p.key, label: `${p.name} · สูงสุด ${p.branchQuota} สาขา` }))}
            />
          </Field>
        </div>
        <Field label="ชื่อสาขาแรก (ไม่บังคับ)" hint="เว้นว่างไว้จะใช้ “สาขาหลัก”" error={e.firstBranchName}>
          <Input name="firstBranchName" defaultValue={v.firstBranchName} maxLength={80} />
        </Field>
      </fieldset>

      {withAccount && (
        <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
          <ul className="list-disc space-y-1 pl-5 text-sm text-stone-600">
            {SIGNUP_NOTICE.map((line) => <li key={line}>{line}</li>)}
          </ul>
          <label className="mt-3 flex items-start gap-3 text-sm text-stone-800">
            <input type="checkbox" name="consent" className="mt-0.5 size-5 shrink-0 accent-brand-700" required />
            <span>ยอมรับเงื่อนไขข้างต้น</span>
          </label>
          {e.consent && <p className="mt-2 text-sm text-red-700">{e.consent}</p>}
        </div>
      )}

      {state.error && <ErrorNotice message={state.error} />}

      <Button type="submit" size="lg" className="w-full" loading={pending}>
        {pending ? "กำลังเปิดร้าน…" : withAccount ? "สมัครและเริ่มทดลองใช้" : "เปิดร้านทดลอง"}
      </Button>
      {withAccount && (
        <p className="text-center text-sm text-stone-500">
          มีบัญชีอยู่แล้ว?{" "}
          <Link href="/login" className="font-medium text-brand-800 underline-offset-2 hover:underline">เข้าสู่ระบบ</Link>
        </p>
      )}
    </form>
  );
}

function CheckEmail({ email }: { email: string }) {
  return (
    <div role="status" className="py-4 text-center">
      <span className="mx-auto mb-4 grid size-12 place-items-center rounded-full bg-emerald-50 text-emerald-700">
        <Icon name="check" size={22} />
      </span>
      <h2 className="text-lg font-semibold text-stone-900">ยืนยันอีเมลเพื่อเปิดร้าน</h2>
      <p className="mt-2 text-sm text-stone-600">
        เราส่งลิงก์ไปที่ <span className="font-medium text-stone-900">{email}</span> กดลิงก์ในอีเมลแล้วระบบจะพากลับมาเปิดร้านให้
      </p>
      <p className="mt-4 text-xs text-stone-500">ไม่เห็นอีเมล? ดูในโฟลเดอร์จดหมายขยะ หรือรอสักครู่แล้วสมัครใหม่ด้วยอีเมลเดิม</p>
    </div>
  );
}
