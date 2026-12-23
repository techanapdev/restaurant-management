"use client";
import { useState } from "react";
import { Button, Card, ErrorNotice } from "@/components/ui";
import { date } from "@/lib/format";
import * as partnersApi from "./api-client";
import type { PartnerInvitationPreview } from "./schema";

/** A link to join a partner's team: sign in with the invited email, then accept. */
export function PartnerInvitationScreen({ token, invitation: inv, signedInEmail, signOut, authForm }: {
  token: string;
  invitation: PartnerInvitationPreview;
  signedInEmail: string | null;
  signOut: (form: FormData) => Promise<void>;
  /** Sign in or sign up with the invited email. */
  authForm: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sameEmail = signedInEmail?.toLowerCase() === inv.email.toLowerCase();

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await partnersApi.acceptPartnerInvitation(token);
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load drops what was cached before joining
      window.location.assign("/setup");
    } catch (err) {
      setError(err instanceof Error ? err.message : "รับคำเชิญไม่สำเร็จ");
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-5 p-6">
      <div>
        <p className="text-sm text-stone-600">คำเชิญเข้าทีมพาร์ตเนอร์</p>
        <h1 className="text-2xl font-semibold">{inv.partnerName}</h1>
        <p className="mt-1 text-stone-600">เปิดร้านและช่วยตั้งค่าให้ลูกค้าในนามทีมนี้ · ส่งถึง {inv.email}</p>
      </div>
      {inv.status === "accepted" && <p className="rounded-lg bg-stone-100 p-3 text-sm">คำเชิญนี้ถูกใช้แล้ว เข้าสู่ระบบเพื่อเริ่มงาน</p>}
      {inv.status === "expired" && <p className="rounded-lg bg-stone-100 p-3 text-sm">คำเชิญนี้ใช้ไม่ได้แล้ว (ลิงก์ใช้ได้ถึง {date(inv.expiresAt)}) ขอลิงก์ใหม่จากผู้เชิญ</p>}
      {inv.status === "open" && !signedInEmail && authForm}
      {inv.status === "open" && signedInEmail && !sameEmail && (
        <div className="space-y-3 text-sm">
          <p>คุณเข้าสู่ระบบด้วย {signedInEmail} แต่คำเชิญนี้ส่งถึง {inv.email}</p>
          <form action={signOut}>
            <input type="hidden" name="next" value={`/invite/partner/${token}`} />
            <Button type="submit" variant="secondary">ออกจากระบบแล้วใช้อีเมลที่ได้รับเชิญ</Button>
          </form>
        </div>
      )}
      {inv.status === "open" && sameEmail && (
        <div className="space-y-4">
          {error && <ErrorNotice message={error} />}
          <Button onClick={accept} loading={busy} size="lg" className="w-full">เข้าทีม</Button>
        </div>
      )}
    </Card>
  );
}
