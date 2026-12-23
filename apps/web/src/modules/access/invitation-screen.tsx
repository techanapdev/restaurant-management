"use client";
import { useState } from "react";
import { Button, Card, ErrorNotice } from "@/components/ui";
import { date } from "@/lib/format";
import * as accessApi from "./api-client";
import type { InvitationPreview } from "./schema";
import { InviteAuthForm } from "./ui/invite-auth-form";
import { SetupConsent } from "./ui/setup-consent";

/**
 * An invitation link: who invited you to which shop, then sign in (or sign up)
 * with the invited email and accept. Owners can let the setup team in here.
 */
export function InvitationScreen({ token, invitation, signedInEmail, signOut }: {
  token: string;
  invitation: InvitationPreview;
  signedInEmail: string | null;
  signOut: (form: FormData) => Promise<void>;
}) {
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isOwner = invitation.roleKey === "owner";
  const sameEmail = signedInEmail?.toLowerCase() === invitation.email.toLowerCase();

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await accessApi.acceptInvitation(token, { setupConsent: isOwner && consent });
      // /home knows which page the new role opens on; a full load drops what was cached before joining.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load on purpose, see above
      window.location.assign("/home");
    } catch (err) {
      setError(err instanceof Error ? err.message : "รับคำเชิญไม่สำเร็จ");
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-5 p-6">
      <div>
        <p className="text-sm text-stone-500">คำเชิญเข้าร่วมร้าน</p>
        <h1 className="text-2xl font-semibold">{invitation.tenantName}</h1>
        <p className="mt-1 text-stone-600">
          ในฐานะ <strong>{invitation.roleName}</strong>
          {invitation.branchName ? ` สาขา${invitation.branchName}` : ""} · ส่งถึง {invitation.email}
        </p>
      </div>

      {invitation.status === "accepted" && <p className="rounded-lg bg-stone-100 p-3 text-sm">คำเชิญนี้ถูกใช้แล้ว เข้าสู่ระบบเพื่อเข้าร้าน</p>}
      {invitation.status === "expired" && (
        <p className="rounded-lg bg-stone-100 p-3 text-sm">คำเชิญหมดอายุเมื่อ {date(invitation.expiresAt)} ขอให้ผู้เชิญส่งลิงก์ใหม่</p>
      )}

      {invitation.status === "open" && !signedInEmail && <InviteAuthForm token={token} email={invitation.email} />}

      {invitation.status === "open" && signedInEmail && !sameEmail && (
        <div className="space-y-3 text-sm">
          <p>คุณเข้าสู่ระบบด้วย {signedInEmail} แต่คำเชิญนี้ส่งถึง {invitation.email}</p>
          <form action={signOut}><input type="hidden" name="next" value={`/invite/${token}`} /><Button type="submit" variant="secondary">ออกจากระบบแล้วใช้อีเมลที่ได้รับเชิญ</Button></form>
        </div>
      )}

      {invitation.status === "open" && sameEmail && (
        <div className="space-y-4">
          {isOwner && invitation.setupTeam && (
            <SetupConsent team={invitation.setupTeam} checked={consent} onChange={setConsent} />
          )}
          {error && <ErrorNotice message={error} />}
          <Button onClick={accept} disabled={busy} size="lg" className="w-full">
            {busy ? "กำลังรับคำเชิญ…" : "รับคำเชิญ"}
          </Button>
          {isOwner && invitation.setupTeam && !consent && (
            <p className="text-center text-xs text-stone-500">ไม่ยินยอมก็รับคำเชิญได้ ทีมเซตอัปจะยังเข้าร้านไม่ได้จนกว่าคุณให้สิทธิ์</p>
          )}
        </div>
      )}
    </Card>
  );
}
