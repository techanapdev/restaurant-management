"use client";
import { useState } from "react";
import { normalizeThaiPhone } from "@rm/restaurant";
import { canSignUp, memberPrivacyNotice } from "@rm/platform/privacy";
import { Button, ErrorNotice, Field, Input } from "@/components/ui";
import type { LiffShop } from "../schema";

export interface JoinValues { privacyNoticeVersion: string; marketing: boolean; phone?: string }

const Check = ({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) => (
  <label className="flex min-h-11 items-start gap-3 py-1 text-sm text-stone-700">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-6 shrink-0 accent-stone-900" />
    <span>{children}</span>
  </label>
);

/** Become a member with LINE: the privacy notice, consent, and a phone (required to use an invitation). */
export function JoinForm({ shop, invited, busy, error, onJoin }: {
  shop: LiffShop;
  invited: boolean;
  busy: boolean;
  error: string | null;
  onJoin: (v: JoinValues) => void;
}) {
  const [phone, setPhone] = useState("");
  const [keepData, setKeepData] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [tried, setTried] = useState(false);
  const notice = memberPrivacyNotice({ name: shop.name, legalName: shop.legalName });
  const clean = normalizeThaiPhone(phone);
  const phoneOk = clean !== null || (!invited && phone.trim() === "");
  const consent = canSignUp({ keepData, marketing });

  return (
    <form className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 text-stone-900" noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (phoneOk && consent) onJoin({ privacyNoticeVersion: notice.version, marketing, phone: clean ?? undefined });
      }}>
      <h2 className="text-lg font-semibold">สมัครสมาชิก</h2>
      <Field label={invited ? "เบอร์โทร" : "เบอร์โทร (ไม่บังคับ)"} hint="พนักงานใช้เบอร์นี้หาส่วนลดและแต้มของคุณ" error={tried && !phoneOk ? "เบอร์โทรไม่ถูกต้อง" : null}>
        <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="08x-xxx-xxxx" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </Field>
      <div className="rounded-lg bg-stone-50 p-3 text-sm">
        <p className="font-medium text-stone-800">ข้อมูลส่วนตัวของคุณ</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-stone-600">{notice.summary.map((l) => <li key={l}>{l}</li>)}</ul>
        <a href={`/privacy/${shop.slug}`} target="_blank" rel="noopener" className="mt-2 inline-block py-1 font-medium underline underline-offset-2">อ่านประกาศฉบับเต็ม</a>
      </div>
      <div>
        <Check checked={keepData} onChange={setKeepData}>ยินยอมให้ร้านเก็บเบอร์โทร ชื่อ และประวัติแต้ม <span className="text-stone-500">(จำเป็น)</span></Check>
        {tried && !consent && <p role="alert" className="text-xs text-red-700">ต้องยินยอมก่อนสมัครสมาชิก</p>}
        <Check checked={marketing} onChange={setMarketing}>รับข่าวสารและคูปองทาง LINE <span className="text-stone-500">(ไม่บังคับ ปิดได้ทุกเมื่อ)</span></Check>
      </div>
      {error && <ErrorNotice message={error} />}
      <Button type="submit" size="lg" className="w-full bg-[var(--brand-primary)]! text-[var(--brand-primary-fg)]! hover:opacity-90" loading={busy}>
        {invited ? "สมัครและรับส่วนลด" : "สมัครสมาชิก"}
      </Button>
    </form>
  );
}
