"use client";
import { useState } from "react";
import { memberPrivacyNotice } from "@rm/platform/privacy";
import { Button, Dialog, ErrorNotice, Field, Input, Select } from "@/components/ui";
import { GENDERS, GENDER_LABEL, type Gender } from "@rm/platform/segment";
import type { LiffShop, LineMember, MemberProfile } from "../schema";

export type ProfileValues = MemberProfile & { privacyNoticeVersion: string };

/** Birthday, gender and email: all optional, and each can be cleared again. */
export function ProfileForm({ shop, profile, emailNews, busy, error, onSave, onClose }: {
  shop: Pick<LiffShop, "name" | "legalName" | "slug">;
  profile: MemberProfile | null;
  emailNews: LineMember["emailNews"];
  busy: boolean;
  error: string | null;
  onSave: (v: ProfileValues) => void;
  onClose: () => void;
}) {
  const [birthday, setBirthday] = useState(profile?.birthday ?? "");
  const [gender, setGender] = useState<Gender | "">(profile?.gender ?? "");
  const [email, setEmail] = useState(profile?.email ?? "");
  const notice = memberPrivacyNotice({ name: shop.name, legalName: shop.legalName });

  return (
    <Dialog open onClose={() => !busy && onClose()} title="ข้อมูลของฉัน" description="ใส่เฉพาะที่อยากบอกร้าน ลบออกได้ทุกเมื่อ">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        onSave({ privacyNoticeVersion: notice.version, birthday: birthday || null, gender: gender || null, email: email.trim() || null });
      }}>
        <Field label="วันเกิด"><Input type="date" min="1900-01-01" autoComplete="bday" value={birthday} onChange={(e) => setBirthday(e.target.value)} /></Field>
        <Field label="เพศ">
          <Select value={gender} onChange={(e) => setGender(e.target.value as Gender | "")}
            options={[{ value: "", label: "ไม่ระบุ" }, ...GENDERS.map((g) => ({ value: g, label: GENDER_LABEL[g] }))]} />
        </Field>
        <Field label="อีเมล"><Input type="email" inputMode="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        {(emailNews === "on" || emailNews === "pending") && email.trim().toLowerCase() !== (profile?.email ?? "") && (
          <p role="status" className="text-sm text-stone-600">เปลี่ยนอีเมลแล้ว ข่าวทางอีเมลจะปิดไว้จนกว่าจะเปิดและยืนยันอีเมลใหม่</p>
        )}
        <p className="text-sm text-stone-600">
          ร้านใช้ดูภาพรวมสมาชิก และเลือกโปรโมชันที่เหมาะกับคุณถ้าคุณเปิดรับข่าวสาร{" "}
          <a href={`/privacy/${shop.slug}`} target="_blank" rel="noopener" className="underline underline-offset-2">อ่านประกาศฉบับเต็ม</a>
        </p>
        {error && <ErrorNotice message={error} />}
        <Button type="submit" size="lg" variant="themed" className="w-full" loading={busy}>ยอมรับและบันทึก</Button>
      </form>
    </Dialog>
  );
}
