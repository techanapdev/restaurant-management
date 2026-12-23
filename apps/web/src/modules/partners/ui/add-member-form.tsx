"use client";
import { useState } from "react";
import { Button, Field, Input } from "@/components/ui";
import { CopyLink } from "@/components/copy-link";

/** Add someone who already has an account, or make a link for someone who does not. */
export function AddMemberForm({ busy, link, onAdd, onInvite }: {
  busy: boolean;
  /** The link just made. It cannot be shown again. */
  link: { email: string; token: string } | null;
  onAdd: (email: string) => Promise<boolean>;
  onInvite: (email: string) => Promise<boolean>;
}) {
  const [email, setEmail] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const how = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "invite" ? onInvite : onAdd;
    if (await how(email.trim())) setEmail("");
  }
  return (
    <div className="mb-4 space-y-3">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <Field label="อีเมล" className="min-w-56 flex-1">
          <Input type="email" required maxLength={200} autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Button type="submit" value="add" variant="secondary" className="h-11" disabled={busy}>เพิ่มคนที่มีบัญชีแล้ว</Button>
        <Button type="submit" value="invite" variant="secondary" className="h-11" disabled={busy}>สร้างลิงก์เชิญ</Button>
      </form>
      {link && (
        <div role="status" className="space-y-2 border-l-2 border-brand-700 pl-3 text-sm text-stone-700">
          <p>ส่งลิงก์นี้ให้ {link.email} ใช้ได้ 7 วัน คัดลอกตอนนี้ เพราะระบบแสดงให้ครั้งเดียว</p>
          <CopyLink path={`/invite/partner/${link.token}`} />
        </div>
      )}
    </div>
  );
}
