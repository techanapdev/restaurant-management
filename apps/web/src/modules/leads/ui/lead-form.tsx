"use client";

import { useEffect, useRef, useState } from "react";
import { Button, ErrorNotice, Field, Icon, Input, Select, Textarea } from "@/components/ui";
import { ApiRequestError, NetworkError } from "@/lib/api/client";
import { sendLead } from "../api-client";
import { LEAD_NOTICE } from "../constants";
import type { LeadBody, LeadFieldErrors } from "../schema";

/** Fired by "เลือกแพ็กเกจนี้" on the pricing cards so the form picks that plan. */
export const CHOOSE_PLAN_EVENT = "lead:choose-plan";

type Phase = { kind: "editing" } | { kind: "sending" } | { kind: "sent" } | { kind: "failed"; message: string; retry: boolean };

const EMPTY = { shopName: "", contactName: "", phone: "", email: "", branchCount: "1", planKey: "", message: "", website: "" };

/**
 * The landing contact form. Validates with the same schema as the API, keeps what was
 * typed when sending fails, and says plainly what happens next once sent.
 */
export function LeadForm({ plans }: { plans: readonly { key: string; name: string; branchQuota: number }[] }) {
  const [values, setValues] = useState(EMPTY);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<LeadFieldErrors>({});
  const [phase, setPhase] = useState<Phase>({ kind: "editing" });
  const firstField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const choose = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      setValues((v) => ({ ...v, planKey: key }));
      firstField.current?.focus({ preventScroll: true });
    };
    window.addEventListener(CHOOSE_PLAN_EVENT, choose);
    return () => window.removeEventListener(CHOOSE_PLAN_EVENT, choose);
  }, []);

  const set = (name: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setValues((v) => ({ ...v, [name]: e.target.value }));
    if (errors[name as keyof LeadFieldErrors]) setErrors((x) => ({ ...x, [name]: undefined }));
  };

  async function send() {
    if (phase.kind === "sending") return;
    const body: LeadBody = {
      ...values,
      planKey: values.planKey || undefined,
      message: values.message || undefined,
      consent: consent as true,
    };
    // The API checks every field with the shared schema; only consent is checked here first.
    if (!consent) {
      setErrors({ consent: "ต้องยอมรับก่อนส่ง" });
      return;
    }
    setErrors({});
    setPhase({ kind: "sending" });
    try {
      await sendLead(body);
      setPhase({ kind: "sent" });
    } catch (err) {
      if (err instanceof ApiRequestError && err.body.issues?.length) {
        setErrors(fieldErrors(err.body.issues));
        setPhase({ kind: "editing" });
      } else if (err instanceof ApiRequestError && err.status === 429) {
        setPhase({ kind: "failed", message: err.body.message, retry: false });
      } else if (err instanceof NetworkError) {
        setPhase({ kind: "failed", message: "ส่งไม่สำเร็จ เพราะเชื่อมต่ออินเทอร์เน็ตไม่ได้ ข้อมูลที่กรอกยังอยู่ ลองส่งใหม่อีกครั้ง", retry: true });
      } else {
        setPhase({ kind: "failed", message: "ส่งไม่สำเร็จ ข้อมูลที่กรอกยังอยู่ ลองส่งใหม่อีกครั้ง", retry: true });
      }
    }
  }

  if (phase.kind === "sent") {
    return (
      <div role="status" className="flex flex-col items-center rounded-xl border border-stone-200 bg-white px-6 py-12 text-center shadow-card">
        <span className="mb-4 grid size-12 place-items-center rounded-full bg-emerald-50 text-emerald-700">
          <Icon name="check" size={24} />
        </span>
        <p className="text-lg font-semibold text-stone-900">ได้รับข้อมูลแล้ว</p>
        <p className="mt-2 max-w-sm text-stone-600">
          ทีมงานจะโทรกลับที่เบอร์ {values.phone} ในวันทำการ ถ้าต้องการแก้ข้อมูล แจ้งทีมงานตอนที่ติดต่อไปได้เลย
        </p>
        <Button variant="secondary" className="mt-6" onClick={() => { setValues(EMPTY); setConsent(false); setPhase({ kind: "editing" }); }}>
          ส่งข้อมูลของอีกร้าน
        </Button>
      </div>
    );
  }

  const sending = phase.kind === "sending";
  return (
    <form onSubmit={(e) => { e.preventDefault(); void send(); }} noValidate className="space-y-5 rounded-xl border border-stone-200 bg-white p-5 shadow-card sm:p-6" aria-busy={sending}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="ชื่อร้าน" error={errors.shopName}>
          <Input ref={firstField} name="shopName" autoComplete="organization" value={values.shopName} onChange={set("shopName")} maxLength={120} required />
        </Field>
        <Field label="ชื่อผู้ติดต่อ" error={errors.contactName}>
          <Input name="contactName" autoComplete="name" value={values.contactName} onChange={set("contactName")} maxLength={100} required />
        </Field>
        <Field label="เบอร์โทร" error={errors.phone}>
          <Input name="phone" type="tel" inputMode="tel" autoComplete="tel" value={values.phone} onChange={set("phone")} maxLength={20} required />
        </Field>
        <Field label="อีเมล (ไม่บังคับ)" error={errors.email}>
          <Input name="email" type="email" autoComplete="email" value={values.email} onChange={set("email")} maxLength={200} />
        </Field>
        <Field label="จำนวนสาขา" error={errors.branchCount}>
          <Input name="branchCount" type="number" inputMode="numeric" min={1} max={500} value={values.branchCount} onChange={set("branchCount")} required />
        </Field>
        <Field label="แพ็กเกจที่สนใจ" error={errors.planKey}>
          <Select
            name="planKey"
            value={values.planKey}
            onChange={set("planKey")}
            options={[{ value: "", label: "ยังไม่แน่ใจ ให้ทีมงานแนะนำ" }, ...plans.map((p) => ({ value: p.key, label: `${p.name} (${p.branchQuota} สาขา)` }))]}
          />
        </Field>
      </div>
      <Field label="อยากเล่าอะไรเพิ่ม (ไม่บังคับ)" hint="เช่น ประเภทร้าน ระบบที่ใช้อยู่ หรือเวลาที่สะดวกให้โทร" error={errors.message}>
        <Textarea name="message" rows={3} value={values.message} onChange={set("message")} maxLength={1000} />
      </Field>

      {/* Honeypot: hidden from people and screen readers; bots fill every field. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>เว็บไซต์ <input tabIndex={-1} autoComplete="off" name="website" value={values.website} onChange={set("website")} /></label>
      </div>

      <div className="rounded-lg bg-stone-50 p-4 text-sm text-stone-600 ring-1 ring-stone-200">
        <ul className="list-disc space-y-1 pl-5">
          {LEAD_NOTICE.map((line) => <li key={line}>{line}</li>)}
        </ul>
        <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-stone-800">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => { setConsent(e.target.checked); if (errors.consent) setErrors((x) => ({ ...x, consent: undefined })); }}
            className="mt-0.5 size-5 shrink-0 accent-brand-700"
            aria-invalid={errors.consent ? true : undefined}
            aria-describedby={errors.consent ? "lead-consent-error" : undefined}
          />
          <span>ยินยอมให้เก็บข้อมูลข้างต้นเพื่อติดต่อกลับ</span>
        </label>
        {errors.consent && <p id="lead-consent-error" className="mt-1.5 text-xs text-red-700">{errors.consent}</p>}
      </div>

      {phase.kind === "failed" && (
        <ErrorNotice message={phase.message} onRetry={phase.retry ? () => void send() : undefined} />
      )}

      <Button type="submit" size="lg" loading={sending} className="w-full sm:w-auto">
        {sending ? "กำลังส่ง…" : "ส่งข้อมูลให้ทีมงานติดต่อกลับ"}
      </Button>
    </form>
  );
}

function fieldErrors(issues: readonly { path: string; message: string }[]): LeadFieldErrors {
  const out: LeadFieldErrors = {};
  for (const i of issues) {
    // The API names fields "body.<field>".
    const key = i.path.replace(/^body\./, "").split(".")[0] as keyof LeadFieldErrors;
    out[key] ??= i.message;
  }
  return out;
}
