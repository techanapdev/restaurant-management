"use client";
import { useState } from "react";
import Link from "next/link";
import type { BillPolicy } from "@rm/restaurant";
import { Button, Field, Input, Panel, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import { PAYMENT_LABELS, PAYMENT_METHODS, type PaymentMethod } from "@/modules/checkout/payment-methods";
import { MAX_SERVICE_CHARGE_RATE, MAX_VAT_RATE } from "../limits";
import type { BillingPolicyBody, BranchBillingPolicy } from "../schema";
import { BillPreview } from "./bill-preview";

type VatMode = BillingPolicyBody["billing"]["vatMode"];
type Timing = "before" | "after";

const VAT_MODES = [
  { value: "inclusive", label: "รวมในราคาเมนูแล้ว" },
  { value: "exclusive", label: "บวกเพิ่มตอนคิดเงิน" },
  { value: "none", label: "ไม่คิด VAT" },
] as const satisfies ReadonlyArray<{ value: VatMode; label: string }>;

const TIMINGS = [
  { value: "after", label: "จ่ายหลังทาน" },
  { value: "before", label: "จ่ายก่อน (ตอนสั่ง)" },
] as const satisfies ReadonlyArray<{ value: Timing; label: string }>;

/** "7" → 0.07; null when not a number in 0..max (at most 2 decimals of a percent). */
function parseRate(text: string, max: number): number | null {
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(text.trim())) return null;
  const rate = Math.round(Number(text) * 100) / 10_000;
  return rate >= 0 && rate <= max ? rate : null;
}
const toPercentText = (rate: number) => String(Math.round(rate * 10_000) / 100);

export function BillingForm({ initial, tenantId, saving, onSave }: {
  initial: BranchBillingPolicy;
  tenantId: string;
  saving: boolean;
  onSave: (body: BillingPolicyBody) => void;
}) {
  const [vatMode, setVatMode] = useState<VatMode>(initial.billing.vatMode);
  const [vatText, setVatText] = useState(toPercentText(initial.billing.vatRate));
  const [serviceText, setServiceText] = useState(toPercentText(initial.billing.serviceChargeRate));
  const [dineIn, setDineIn] = useState<Timing>(initial.payTiming.dine_in);
  const [takeaway, setTakeaway] = useState<Timing>(initial.payTiming.takeaway);
  const [methods, setMethods] = useState<PaymentMethod[]>(initial.paymentMethods);

  const vatRate = parseRate(vatText, MAX_VAT_RATE);
  const serviceRate = parseRate(serviceText, MAX_SERVICE_CHARGE_RATE);
  const policy: BillPolicy | null = vatRate !== null && serviceRate !== null
    ? { vatMode, vatRate, serviceChargeRate: serviceRate } : null;
  const valid = policy !== null && methods.length > 0;

  const toggle = (m: PaymentMethod, on: boolean) =>
    setMethods((cur) => PAYMENT_METHODS.filter((x) => (x === m ? on : cur.includes(x))));

  return (
    <form
      className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)]"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid || !policy) return;
        onSave({ billing: policy, payTiming: { dine_in: dineIn, takeaway }, paymentMethods: methods });
      }}
    >
      <div className="space-y-4">
        <Panel title="ภาษีมูลค่าเพิ่ม (VAT)">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="คิด VAT แบบ">
              <Select<VatMode> options={VAT_MODES} value={vatMode} onChange={(e) => setVatMode(e.target.value as VatMode)} />
            </Field>
            <Field label="อัตรา VAT (%)" hint={vatMode === "none" ? "ไม่ใช้เมื่อไม่คิด VAT" : "ปกติ 7"}
              error={vatRate === null ? "ใส่ 0 ถึง 10" : null}>
              <Input inputMode="decimal" value={vatText} disabled={vatMode === "none"} className="tabular-nums"
                onChange={(e) => setVatText(e.target.value.replace(/[^\d.]/g, ""))} />
            </Field>
          </div>
        </Panel>

        <Panel title="ค่าบริการ" description="คิดจากค่าอาหารหลังหักส่วนลด ใช้กับทุกบิลของสาขานี้">
          <Field label="ค่าบริการ (%)" hint="0 = ไม่คิดค่าบริการ" error={serviceRate === null ? "ใส่ 0 ถึง 20" : null}
            className="sm:max-w-xs">
            <Input inputMode="decimal" value={serviceText} className="tabular-nums"
              onChange={(e) => setServiceText(e.target.value.replace(/[^\d.]/g, ""))} />
          </Field>
        </Panel>

        <Panel title="จ่ายก่อนหรือหลัง" description="สำหรับออร์เดอร์ที่สั่งหน้าเคาน์เตอร์ ลูกค้าที่นั่งโต๊ะจ่ายหลังทานเสมอ">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="ทานที่ร้าน">
              <Select<Timing> options={TIMINGS} value={dineIn} onChange={(e) => setDineIn(e.target.value as Timing)} />
            </Field>
            <Field label="สั่งกลับบ้าน">
              <Select<Timing> options={TIMINGS} value={takeaway} onChange={(e) => setTakeaway(e.target.value as Timing)} />
            </Field>
          </div>
        </Panel>

        <Panel title="วิธีรับชำระ" description="แคชเชียร์เลือกได้เฉพาะวิธีที่เปิดไว้">
          <div className="grid gap-2 sm:grid-cols-2">
            {PAYMENT_METHODS.map((m) => (
              <label key={m}
                className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm",
                  methods.includes(m) ? "border-brand-600 bg-brand-50" : "border-stone-200")}>
                <input type="checkbox" className="size-5 accent-brand-700" checked={methods.includes(m)}
                  onChange={(e) => toggle(m, e.target.checked)} />
                {PAYMENT_LABELS[m]}
              </label>
            ))}
          </div>
          {methods.length === 0 && <p className="mt-2 text-xs text-red-700">เลือกอย่างน้อย 1 วิธี</p>}
          {methods.includes("promptpay") && !initial.promptPayConfigured && (
            <p className="mt-3 text-sm text-amber-800">
              สาขานี้ยังไม่มีเลขพร้อมเพย์ เจ้าของร้านตั้งได้ที่{" "}
              <Link href={`/t/${tenantId}/payout`} className="underline underline-offset-2">บัญชีรับเงิน</Link>
            </p>
          )}
        </Panel>
      </div>

      <div className="space-y-4 md:sticky md:top-4">
        <Panel title="ตัวอย่างบิล" description="คิดแบบเดียวกับเครื่อง POS">
          <BillPreview policy={policy} />
        </Panel>
        <Button type="submit" size="lg" className="w-full" disabled={!valid} loading={saving}>
          บันทึก
        </Button>
        <p className="text-xs text-stone-500">บิลที่ชำระแล้วไม่เปลี่ยน บิลที่ออกหลังบันทึกใช้ค่าใหม่</p>
      </div>
    </form>
  );
}
