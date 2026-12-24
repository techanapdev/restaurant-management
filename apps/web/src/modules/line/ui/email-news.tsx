"use client";
import { Button, Switch } from "@/components/ui";
import type { LineMember } from "../schema";

/** News by email: a choice of its own, on only after the link in the email is pressed. */
export function EmailNews({ state, email, busy, privacyHref, onChange, onEditProfile }: {
  state: NonNullable<LineMember["emailNews"]>;
  email: string | null;
  busy: boolean;
  privacyHref: string;
  onChange: (on: boolean) => void;
  onEditProfile: () => void;
}) {
  const asked = state === "on" || state === "pending";
  return (
    <div className="mt-4 space-y-2 border-t border-stone-200 pt-4 text-sm text-stone-600">
      <Switch label="รับข่าวสารทางอีเมล" checked={asked} disabled={busy || (!asked && (!email || state === "stopped"))} onChange={onChange} className="min-h-11" />
      {!email ? (
        <>
          <p>ใส่อีเมลก่อน แล้วจึงเปิดรับข่าวทางอีเมลได้</p>
          <Button variant="secondary" disabled={busy} onClick={onEditProfile}>ใส่อีเมล</Button>
        </>
      ) : state === "stopped" ? (
        <>
          <p>ส่งไปที่ <span className="break-all">{email}</span> ไม่ได้ เปลี่ยนเป็นอีเมลอื่นเพื่อรับข่าว</p>
          <Button variant="secondary" disabled={busy} onClick={onEditProfile}>เปลี่ยนอีเมล</Button>
        </>
      ) : state === "pending" ? (
        <>
          <p role="status"><span className="font-semibold text-stone-900">รอยืนยัน</span> กดลิงก์ในอีเมลที่ส่งไป <span className="break-all">{email}</span> ภายใน 24 ชั่วโมง ถ้าไม่เจอ ดูในอีเมลขยะ</p>
          <Button variant="secondary" disabled={busy} onClick={() => onChange(true)}>ส่งลิงก์อีกครั้ง</Button>
        </>
      ) : state === "on" ? (
        <p>ส่งไปที่ <span className="break-all">{email}</span> เลิกรับได้ที่นี่หรือจากลิงก์ในอีเมล</p>
      ) : (
        <p>
          เปิดเพื่อยินยอมรับข่าวและโปรโมชันที่ <span className="break-all">{email}</span> เราจะส่งลิงก์ยืนยันไปก่อน{" "}
          <a href={privacyHref} target="_blank" rel="noopener" className="underline underline-offset-2">อ่านประกาศความเป็นส่วนตัว</a>
        </p>
      )}
    </div>
  );
}
