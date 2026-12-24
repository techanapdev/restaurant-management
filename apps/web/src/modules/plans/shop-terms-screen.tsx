"use client";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { PLAN_FEATURES, type PlanFeature } from "@rm/platform/billing";
import { Badge, Button, ErrorNotice, Field, Input, Panel, Select, Textarea, useConfirm, useToast } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import { date, num } from "@/lib/format";
import * as plansApi from "./api-client";
import { addonPriceLine, CYCLES, priceText, sizeText } from "./format";
import type { AdminPlan, AdminShopTerms, ShopTermsBody } from "./schema";
import { amountOf, textOf } from "./ui/amount";
import { TermChanges } from "./ui/term-changes";

type Choice = "plan" | "on" | "off";
const choiceOf = (v: boolean | undefined): Choice => (v === undefined ? "plan" : v ? "on" : "off");

/** One shop: what it has now, and terms only it gets. */
export function ShopTermsScreen({ shop, plans }: { shop: AdminShopTerms; plans: AdminPlan[] }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(() => router.refresh(), [router]);
  const { busy, run } = useActionRunner(setError, refresh);
  const [planKey, setPlanKey] = useState(shop.planKey);
  const [cycle, setCycle] = useState(shop.cycle);
  const [branches, setBranches] = useState(textOf(shop.deal.branches));
  const [monthly, setMonthly] = useState(textOf(shop.deal.monthly));
  const [yearly, setYearly] = useState(textOf(shop.deal.yearly));
  const [features, setFeatures] = useState(() => Object.fromEntries(PLAN_FEATURES.map((f) => [f.key, choiceOf(shop.deal.features[f.key])])) as Record<PlanFeature, Choice>);
  const [note, setNote] = useState(shop.deal.note ?? "");
  const [update, setUpdate] = useState(false);
  const plan = plans.find((p) => p.key === planKey);
  const moving = planKey !== shop.planKey;

  // A deal is made for a plan: choosing another starts without it.
  function choose(key: string) {
    const back = key === shop.planKey;
    setPlanKey(key);
    setBranches(back ? textOf(shop.deal.branches) : "");
    setMonthly(back ? textOf(shop.deal.monthly) : "");
    setYearly(back ? textOf(shop.deal.yearly) : "");
    setFeatures(Object.fromEntries(PLAN_FEATURES.map((f) => [f.key, back ? choiceOf(shop.deal.features[f.key]) : "plan"])) as Record<PlanFeature, Choice>);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const own = PLAN_FEATURES.filter((f) => features[f.key] !== "plan").map((f) => [f.key, features[f.key] === "on"]);
    const body: ShopTermsBody = {
      planKey, cycle, branches: amountOf(branches), monthly: amountOf(monthly), yearly: amountOf(yearly),
      features: Object.fromEntries(own) as ShopTermsBody["features"], note: note.trim(), update: update || moving,
    };
    const ok = await confirm({
      title: `เปลี่ยนเงื่อนไขของ ${shop.name}`,
      description: moving ? `ย้ายไปแพ็กเกจ ${plan?.name} ทันที ราคาใหม่ใช้ตั้งแต่รอบชำระถัดไป`
        : update ? "จำนวนสาขาและฟีเจอร์เปลี่ยนตามแพ็กเกจปัจจุบันทันที ราคาใหม่ใช้ตั้งแต่รอบชำระถัดไป"
        : "จำนวนสาขาและฟีเจอร์มีผลทันที ราคาใช้ตั้งแต่รอบชำระถัดไป",
      confirmLabel: "บันทึก",
    });
    if (!ok) return;
    if (await run(() => plansApi.saveShopTerms(shop.id, body))) toast.success("บันทึกเงื่อนไขของร้านแล้ว");
  }

  return (
    <div className="space-y-6">
      <Panel title="ตอนนี้" action={shop.special ? <Badge tone="info">ราคาพิเศษ</Badge> : undefined}
        description={shop.managedBy === "partner" ? "พาร์ตเนอร์เก็บเงินร้านนี้เอง ราคาที่นี่ไม่ถูกใช้" : undefined}>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {([["แพ็กเกจ", shop.planName], ["ราคา", priceText(shop.now)],
            ["สาขา", `ใช้ ${num(shop.branchesUsed)} จาก ${num(shop.now.branches)}`],
            [shop.status === "trial" ? "ทดลองถึง" : "จ่ายแล้วถึง", (shop.status === "trial" ? shop.trialEndsAt : shop.paidUntil)]] as const).map(([k, v], i) => (
            <div key={k}><dt className="text-sm text-stone-500">{k}</dt><dd className="mt-0.5 text-stone-900">{i === 3 ? (v ? date(v) : "ยังไม่มี") : v}</dd></div>
          ))}
        </dl>
        <div className="mt-4 empty:hidden"><TermChanges terms={shop} /></div>
      </Panel>

      <Panel title="เงื่อนไขเฉพาะร้านนี้" description="เว้นว่างไว้เพื่อใช้ตามแพ็กเกจ เงื่อนไขนี้อยู่จนกว่าจะแก้หรือย้ายแพ็กเกจ">
        <form onSubmit={(e) => void save(e)} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="แพ็กเกจ" hint={plan && `${sizeText(plan)} · ${priceText(plan)}`}>
              <Select value={planKey} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => choose(e.target.value)}
                options={plans.map((p) => ({ value: p.key, label: p.published ? p.name : `${p.name} (ซ่อนอยู่)` }))} />
            </Field>
            <Field label="รอบชำระ">
              <Select value={cycle} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setCycle(e.target.value as typeof cycle)}
                options={CYCLES.map((c) => ({ value: c.key, label: c.label }))} />
            </Field>
            <Field label="จำนวนสาขาสูงสุด" className="sm:col-span-2">
              <Input type="number" inputMode="numeric" min={1} max={500} placeholder="ตามแพ็กเกจ" value={branches} onChange={(e) => setBranches(e.target.value)} />
            </Field>
            <Field label="ราคารายเดือนทั้งร้าน รวม VAT (บาท)">
              <Input type="number" inputMode="decimal" min={1} step="0.01" placeholder="ตามแพ็กเกจ" value={monthly} onChange={(e) => setMonthly(e.target.value)} />
            </Field>
            <Field label="ราคารายปีทั้งร้าน รวม VAT (บาท)">
              <Input type="number" inputMode="decimal" min={1} step="0.01" placeholder="ตามแพ็กเกจ" value={yearly} onChange={(e) => setYearly(e.target.value)} />
            </Field>
            {PLAN_FEATURES.map((f) => (
              <Field key={f.key} label={f.label}>
                <Select value={features[f.key]} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setFeatures({ ...features, [f.key]: e.target.value as Choice })}
                  options={[{ value: "plan", label: "ตามแพ็กเกจ" }, { value: "on", label: "เปิดให้ร้านนี้" }, { value: "off", label: "ปิดสำหรับร้านนี้" }]} />
              </Field>
            ))}
          </div>
          <p className="rounded-lg bg-stone-50 p-3 text-sm text-stone-700">
            ราคาส่วนเสริมต่อสาขา (ต่อเดือน / ต่อปี): {addonPriceLine}{" "}
            ระบบไม่บวกให้เอง เมื่อเปิดส่วนเสริมให้ใส่ราคารวมทั้งร้านในช่องราคาด้านบนด้วย
            ราคาพิเศษไม่คูณจำนวนสาขา จึงควรกำหนดจำนวนสาขาสูงสุดไว้ด้วยกัน
          </p>
          <Field label="บันทึกของทีม" hint="เช่น ที่มาของดีล ร้านไม่เห็นข้อความนี้">
            <Textarea rows={2} maxLength={300} value={note} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setNote(e.target.value)} />
          </Field>
          {!moving && (
            <label className="flex min-h-11 items-center gap-3 text-sm text-stone-800">
              <input type="checkbox" className="size-5 shrink-0 accent-brand-700" checked={update} onChange={(e) => setUpdate(e.target.checked)} />
              ปรับเป็นเงื่อนไขล่าสุดของแพ็กเกจทันที ไม่รอรอบชำระถัดไป
            </label>
          )}
          {error && <ErrorNotice message={error} />}
          <Button type="submit" loading={busy}>บันทึก</Button>
        </form>
      </Panel>
    </div>
  );
}
