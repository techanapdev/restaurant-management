"use client";
import { useState } from "react";
import { Button, Dialog, ErrorNotice, Field, Input } from "@/components/ui";
import { date } from "@/lib/format";
import { invitationPath } from "@/modules/access/invitation-path";
import type { CreatedInvitation, InviteStaffBody, StaffOverview } from "../schema";
import { CopyButton, LinkText } from "./copy-button";
import { isBrandRole, RoleBranchFields, type RoleChoice } from "./role-branch-fields";

const EMPTY: RoleChoice = { roleKey: "", branchId: "" };

/**
 * Email + role + branch. After creating, shows the link to send: there is no
 * email sending yet, so the manager copies it into LINE or their own email.
 */
export function InviteDialog({ open, overview, onClose, onInvite }: {
  open: boolean;
  overview: StaffOverview;
  onClose: () => void;
  /** Resolves with the invitation, or undefined when it failed (the screen shows why). */
  onInvite: (body: InviteStaffBody) => Promise<CreatedInvitation | undefined>;
}) {
  const [email, setEmail] = useState("");
  const [choice, setChoice] = useState<RoleChoice>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ email: string; invitation: CreatedInvitation } | null>(null);

  const close = () => {
    setEmail("");
    setChoice(EMPTY);
    setError(null);
    setCreated(null);
    onClose();
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (choice.roleKey === "") return setError("เลือกตำแหน่งก่อน");
    const brand = isBrandRole(overview, choice.roleKey);
    if (!brand && !choice.branchId) return setError("เลือกสาขาก่อน");
    setBusy(true);
    setError(null);
    const invitation = await onInvite({ email: email.trim(), roleKey: choice.roleKey, branchId: brand ? null : choice.branchId });
    setBusy(false);
    if (invitation) setCreated({ email: email.trim(), invitation });
  }

  if (created) {
    const path = invitationPath(created.invitation.token);
    return (
      <Dialog open={open} onClose={close} title="สร้างคำเชิญแล้ว"
        description={`ส่งลิงก์นี้ให้ ${created.email} เอง ทาง LINE หรืออีเมล`}
        footer={<Button onClick={close}>เสร็จแล้ว</Button>}>
        <div className="space-y-3 text-sm text-stone-700">
          <p>ระบบยังไม่ส่งอีเมลให้ พนักงานเปิดลิงก์แล้วเข้าสู่ระบบด้วยอีเมลนี้เพื่อรับคำเชิญ</p>
          <LinkText path={path} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-stone-500">ใช้ได้ถึง {date(created.invitation.expiresAt)}</span>
            <CopyButton path={path} />
          </div>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onClose={close} title="เชิญพนักงาน"
      description="สำหรับพนักงานที่เข้าระบบด้วยอีเมล เช่น ผู้จัดการ แคชเชียร์"
      footer={
        <>
          <Button variant="secondary" onClick={close}>ยกเลิก</Button>
          <Button type="submit" form="invite-staff" loading={busy}>สร้างลิงก์เชิญ</Button>
        </>
      }>
      <form id="invite-staff" onSubmit={submit} className="space-y-4">
        <Field label="อีเมลพนักงาน">
          <Input type="email" required maxLength={200} autoComplete="off" inputMode="email"
            value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
        </Field>
        <RoleBranchFields overview={overview} value={choice} onChange={setChoice} />
        {error && <ErrorNotice message={error} />}
      </form>
    </Dialog>
  );
}
