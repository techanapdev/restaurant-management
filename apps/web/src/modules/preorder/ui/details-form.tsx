"use client";
import Link from "next/link";
import { useState } from "react";
import { saleTimesText, toBaht, type BillTotals, type Cart, type CartAction } from "@rm/restaurant";
import { CartLines } from "@/components/customer-menu/cart-lines";
import { Button, ErrorNotice, Field, Icon, Input, Select, Textarea } from "@/components/ui";
import { useNow } from "@/hooks/use-now";
import { thb } from "@/lib/format";
import { clock, dayLabel, dayOf, MODE_LABEL, PREORDER_NOTICE, type PreorderMode } from "../constants";
import type { FieldErrors, PlaceResult, PreorderDetailsInput } from "../hooks/use-preorder-cart";
import type { PreorderMenu, PreorderMenuItem } from "../schema";
import { ModePicker } from "./mode-picker";

/** The second step: check the dishes, choose when and how, leave a name and phone, and send. */
export function DetailsForm({ menu, timed, modes, mode, onMode, cart, onCart, totals, food, sending, onBack, onSubmit }: {
  /** `slots`: only the times every dish in the cart can be had (at least one). */
  menu: PreorderMenu;
  /** Dishes in the cart sold only at certain times: why some times are missing. */
  timed: readonly PreorderMenuItem[];
  modes: readonly PreorderMode[];
  mode: PreorderMode;
  onMode: (mode: PreorderMode) => void;
  cart: Cart;
  onCart: (action: CartAction) => void;
  /** With the delivery fee, service charge and VAT. */
  totals: BillTotals;
  /** The dishes alone, in baht. */
  food: number;
  sending: boolean;
  onBack: () => void;
  onSubmit: (details: PreorderDetailsInput) => Promise<PlaceResult>;
}) {
  const now = useNow(30_000);
  const [form, setForm] = useState({ name: "", phone: "", address: "", note: "", website: "" });
  const [consent, setConsent] = useState(false);
  /** null: as soon as possible, whatever time that is by the time they send. */
  const [at, setAt] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<string | null>(null);

  const first = menu.slots[0]!;
  const gone = at !== null && !menu.slots.includes(at);
  const time = at ?? first;
  const days = [...new Set(menu.slots.map(dayOf))];
  const day = dayOf(time);
  const missing = mode === "delivery" ? Math.max(0, menu.deliveryMin - food) : 0;
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  async function submit() {
    if (sending) return;
    const found: FieldErrors = {};
    if (!form.name.trim()) found.name = "กรอกชื่อผู้สั่ง";
    if (!form.phone.trim()) found.phone = "กรอกเบอร์โทร";
    if (mode === "delivery" && form.address.trim().length < 10) found.address = "กรอกที่อยู่จัดส่งให้ครบ";
    if (gone) found.wantedAt = "เวลานี้เต็มหรือเลยแล้ว เลือกเวลาใหม่";
    if (!consent) found.consent = "ต้องยอมรับก่อนสั่ง";
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length > 0) {
      // Show the first thing to fix, wherever the page is scrolled.
      requestAnimationFrame(() => document.querySelector("[aria-invalid=true]")?.scrollIntoView({ block: "center" }));
      return;
    }
    const result = await onSubmit({
      wantedAt: time, name: form.name, phone: form.phone, address: mode === "delivery" ? form.address : undefined,
      note: form.note || undefined, website: form.website || undefined,
    });
    if (!result.ok) {
      setErrors(result.fields);
      setFailure(result.message);
    } else if (!result.token) setFailure("ส่งไม่สำเร็จ ลองอีกครั้ง");
  }

  return (
    <form noValidate aria-busy={sending} className="mx-auto max-w-2xl space-y-6 px-4 pt-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <button type="button" onClick={onBack} className="-ml-1 flex min-h-11 items-center gap-1 font-medium"><Icon name="chevron-left" size={18} />เลือกเมนูเพิ่ม</button>

      <section className="rounded-[var(--brand-radius)] border border-stone-200 bg-white p-4 text-stone-900">
        <h2 className="mb-2 font-semibold">รายการที่สั่ง</h2>
        <CartLines cart={cart} onAction={onCart} />
      </section>

      <section className="space-y-4 rounded-[var(--brand-radius)] border border-stone-200 bg-white p-4 text-stone-900">
        {modes.length > 1
          ? <ModePicker modes={modes} value={mode} onChange={onMode} />
          : <h2 className="font-semibold">{MODE_LABEL[mode]}</h2>}
        {mode === "delivery" && menu.deliveryArea && <p className="text-sm text-stone-600">พื้นที่ส่ง: {menu.deliveryArea}</p>}
        <div className="grid grid-cols-2 gap-3">
          <Field label={mode === "delivery" ? "ส่งวันไหน" : "รับวันไหน"}>
            <Select value={day} onChange={(e) => { setAt(menu.slots.find((s) => dayOf(s) === e.target.value) ?? null); setErrors((x) => ({ ...x, wantedAt: undefined })); }}
              options={days.map((d) => ({ value: d, label: dayLabel(`${d}T12:00:00+07:00`, now) }))} />
          </Field>
          <Field label="เวลา" error={errors.wantedAt}>
            <Select value={time} onChange={(e) => { setAt(e.target.value === first ? null : e.target.value); setErrors((x) => ({ ...x, wantedAt: undefined })); }}
              options={[
                ...(gone ? [{ value: time, label: `${clock(time)} (เต็มแล้ว)` }] : []),
                ...menu.slots.filter((s) => dayOf(s) === day).map((s) => ({ value: s, label: s === first ? `${clock(s)} (เร็วสุด)` : `${clock(s)} น.` })),
              ]} />
          </Field>
        </div>
        {timed.length > 0 && <p className="text-sm text-stone-600">เลือกได้เฉพาะเวลาที่มี {timed.map((i) => `${i.name} (${saleTimesText(i.saleTimes ?? [])})`).join(", ")}</p>}
        <Field label="ชื่อผู้สั่ง" error={errors.name}><Input autoComplete="name" value={form.name} onChange={set("name")} maxLength={100} required /></Field>
        <Field label="เบอร์โทร" hint="ร้านใช้โทรหาเรื่องออร์เดอร์นี้" error={errors.phone}>
          <Input type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} maxLength={15} required />
        </Field>
        {mode === "delivery" && (
          <Field label="ที่อยู่จัดส่ง" hint="บ้านเลขที่ ถนน จุดสังเกต" error={errors.address}>
            <Textarea rows={3} autoComplete="street-address" value={form.address} onChange={set("address")} maxLength={400} required />
          </Field>
        )}
        <Field label="หมายเหตุถึงร้าน (ไม่บังคับ)" error={errors.note}><Input value={form.note} onChange={set("note")} maxLength={300} /></Field>
        <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label>เว็บไซต์ <input tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} /></label>
        </div>
        <div className="rounded-lg bg-stone-50 p-4 text-sm text-stone-600 ring-1 ring-stone-200">
          <ul className="list-disc space-y-1 pl-5">{PREORDER_NOTICE.map((l) => <li key={l}>{l}</li>)}</ul>
          <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-2.5 text-stone-800">
            <input type="checkbox" checked={consent} className="size-5 shrink-0 accent-[var(--brand-primary)]" aria-invalid={errors.consent ? true : undefined}
              onChange={(e) => { setConsent(e.target.checked); setErrors((x) => ({ ...x, consent: undefined })); }} />
            <span>ยอมรับให้ร้านเก็บข้อมูลตามข้างต้น (<Link href="/privacy" target="_blank" className="underline">นโยบายความเป็นส่วนตัว</Link>)</span>
          </label>
          {errors.consent && <p className="text-red-700" role="alert">{errors.consent}</p>}
        </div>
      </section>

      <section className="space-y-3 pb-6">
        <dl className="space-y-1 text-sm">
          <Row label="ค่าอาหาร" amount={food} />
          {mode === "delivery" && <Row label="ค่าส่ง" amount={menu.deliveryFee} />}
          {totals.serviceCharge > 0 && <Row label="ค่าบริการ" amount={toBaht(totals.serviceCharge)} />}
          {menu.policy.vatMode === "exclusive" && <Row label="VAT" amount={toBaht(totals.vat)} />}
          <div className="flex justify-between pt-1 text-lg font-semibold"><dt>รวม</dt><dd className="tabular-nums">{thb(toBaht(totals.total))}</dd></div>
        </dl>
        <p className="text-sm opacity-80">{mode === "delivery" ? "ชำระกับร้านตอนรับของ" : "ชำระกับร้านตอนมารับ"} ร้านจะกดรับออร์เดอร์ก่อนเริ่มทำ</p>
        {(failure || missing > 0) && <ErrorNotice message={failure ?? `สั่งจัดส่งขั้นต่ำ ${thb(menu.deliveryMin)} เลือกเพิ่มอีก ${thb(missing)}`} />}
        <Button type="submit" size="lg" variant="themed" className="w-full" loading={sending} disabled={missing > 0}>ส่งออร์เดอร์</Button>
      </section>
    </form>
  );
}

const Row = ({ label, amount }: { label: string; amount: number }) => (
  <div className="flex justify-between"><dt>{label}</dt><dd className="tabular-nums">{thb(amount)}</dd></div>
);
