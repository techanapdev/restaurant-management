"use client";
import { useState } from "react";
import { Button, Dialog, ErrorNotice } from "@/components/ui";
import type { ChangeRoleBody, GrantableRoleKey, StaffMember, StaffOverview } from "../schema";
import { grantableRoles, isBrandRole, RoleBranchFields, type RoleChoice } from "./role-branch-fields";

/** Another role or branch for one person; the old role ends now (history is kept). */
export function ChangeRoleDialog({ member, overview, onClose, onSave }: {
  member: StaffMember;
  overview: StaffOverview;
  onClose: () => void;
  /** True when saved. */
  onSave: (body: ChangeRoleBody) => Promise<boolean>;
}) {
  const current = grantableRoles(overview).some((r) => r.key === member.roleKey);
  const [choice, setChoice] = useState<RoleChoice>({
    roleKey: current ? (member.roleKey as GrantableRoleKey) : "",
    branchId: member.branchId ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (choice.roleKey === "") return setError("เลือกตำแหน่งก่อน");
    const brand = isBrandRole(overview, choice.roleKey);
    if (!brand && !choice.branchId) return setError("เลือกสาขาก่อน");
    setBusy(true);
    const ok = await onSave({ roleKey: choice.roleKey, branchId: brand ? null : choice.branchId });
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Dialog open onClose={onClose} title={`เปลี่ยนตำแหน่ง ${member.name}`}
      description={`ตอนนี้: ${member.roleName}${member.branchName ? ` · ${member.branchName}` : ""}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>ยกเลิก</Button>
          <Button type="submit" form="change-role" loading={busy}>บันทึก</Button>
        </>
      }>
      <form id="change-role" onSubmit={submit} className="space-y-4">
        <RoleBranchFields overview={overview} value={choice} onChange={setChoice} />
        {error && <ErrorNotice message={error} />}
      </form>
    </Dialog>
  );
}
