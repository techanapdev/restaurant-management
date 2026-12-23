"use client";
import { useState } from "react";
import { CopyLink } from "@/components/copy-link";
import { Button, Dialog, ErrorNotice, Field, Input } from "@/components/ui";
import { date } from "@/lib/format";
import { invitationPath } from "../invitation-path";
import type { ReissuedInvitation, SetupShop } from "../schema";

/** A new link for the owner, with a chance to correct the email first. */
export function ReissueDialog({ shop, onClose, onReissue }: {
  shop: SetupShop;
  onClose: () => void;
  onReissue: (email: string) => Promise<ReissuedInvitation>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<ReissuedInvitation | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setBusy(true);
    setError(null);
    try {
      setMade(await onReissue(email));
    } catch (err) {
      setError(err instanceof Error ? err.message : "ออกลิงก์ไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open title={`ลิงก์เจ้าของร้าน ${shop.tenantName}`} description={made ? undefined : "ลิงก์เดิมจะใช้ไม่ได้ทันที"} onClose={onClose}>
      {made ? (
        <div role="status" className="space-y-3 text-sm text-stone-700">
          <p>ส่งลิงก์นี้ให้ {made.email} ใช้ได้ถึง {date(made.expiresAt)}</p>
          <CopyLink path={invitationPath(made.token)} />
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="อีเมลเจ้าของร้าน" hint="แก้ได้ถ้าใส่ผิด เจ้าของต้องเข้าระบบด้วยอีเมลนี้">
            <Input name="email" type="email" defaultValue={shop.ownerEmail} required maxLength={200} autoComplete="off" />
          </Field>
          {error && <ErrorNotice message={error} />}
          <Button type="submit" loading={busy} className="w-full">ออกลิงก์ใหม่</Button>
        </form>
      )}
    </Dialog>
  );
}
