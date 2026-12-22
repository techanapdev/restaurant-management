"use client";
import { useState } from "react";
import { Button, ErrorNotice, Icon, PageHeader, Panel, Skeleton, useConfirm } from "@/components/ui";
import * as staffApi from "./api-client";
import { useStaff } from "./hooks/use-staff";
import type { StaffInvitation, StaffMember, StaffOverview } from "./schema";
import { ChangeRoleDialog } from "./ui/change-role-dialog";
import { InvitationList } from "./ui/invitation-list";
import { InviteDialog } from "./ui/invite-dialog";
import { grantableRoles } from "./ui/role-branch-fields";
import { StaffList } from "./ui/staff-list";

/** Staff who sign in with email: who works here, open invitations, invite / change / remove. */
export function StaffScreen({ tenantId, initial }: { tenantId: string; initial: StaffOverview | null }) {
  const { overview, loadError, busy, reload, run } = useStaff(tenantId, initial);
  const confirm = useConfirm();
  const [inviting, setInviting] = useState(false);
  const [changing, setChanging] = useState<StaffMember | null>(null);

  const canInvite = overview !== null && grantableRoles(overview).length > 0;
  const header = (
    <PageHeader title="พนักงาน"
      description="เชิญพนักงานที่เข้าระบบด้วยอีเมล และกำหนดตำแหน่งกับสาขา"
      actions={canInvite && (
        <Button onClick={() => setInviting(true)}><Icon name="plus" size={16} />เชิญพนักงาน</Button>
      )} />
  );

  if (!overview) {
    return (
      <>
        {header}
        {loadError ? <ErrorNotice message={loadError} onRetry={() => void reload()} /> : <StaffSkeleton />}
      </>
    );
  }

  const revoke = async (i: StaffInvitation) => {
    const ok = await confirm({
      title: i.expired ? `ลบคำเชิญ ${i.email}?` : `ยกเลิกคำเชิญ ${i.email}?`,
      description: "ลิงก์ที่ส่งไปแล้วจะใช้ไม่ได้ ถ้าจะเชิญอีกครั้งต้องสร้างลิงก์ใหม่",
      confirmLabel: i.expired ? "ลบคำเชิญ" : "ยกเลิกคำเชิญ",
      tone: "danger",
    });
    if (ok) await run(() => staffApi.revokeInvitation(tenantId, i.id), "ยกเลิกคำเชิญแล้ว");
  };

  const remove = async (m: StaffMember) => {
    const ok = await confirm({
      title: `เอา ${m.name} ออกจากตำแหน่ง${m.roleName}?`,
      description: `${m.branchName ? `ที่${m.branchName} ` : ""}คนนี้จะเข้าระบบในตำแหน่งนี้ไม่ได้อีก ถ้าจะให้กลับมาต้องเชิญใหม่`,
      confirmLabel: "เอาออก",
      tone: "danger",
    });
    if (ok) await run(() => staffApi.removeStaffRole(tenantId, m.assignmentId), `เอา ${m.name} ออกแล้ว`);
  };

  return (
    <>
      {header}
      <div className="space-y-4">
        {loadError && <ErrorNotice message={loadError} onRetry={() => void reload()} />}

        {overview.invitations.length > 0 && (
          <Panel title="คำเชิญที่รอตอบรับ"
            description="ระบบยังไม่ส่งอีเมลให้ คัดลอกลิงก์แล้วส่งให้พนักงานเองทาง LINE หรืออีเมล">
            <InvitationList invitations={overview.invitations} busy={busy} onRevoke={(i) => void revoke(i)} />
          </Panel>
        )}

        <Panel title="พนักงานตอนนี้"
          description={overview.brandWide ? "ทุกสาขาในร้าน" : "เฉพาะสาขาที่คุณดูแล"}>
          <StaffList staff={overview.staff} onChangeRole={setChanging} onRemove={(m) => void remove(m)} />
          <p className="mt-3 text-xs text-stone-500">พนักงานที่เข้าด้วย PIN เพิ่มหรือลบได้ที่หน้า “พนักงาน PIN และเครื่อง” ของแต่ละสาขา</p>
        </Panel>
      </div>

      <InviteDialog open={inviting} overview={overview} onClose={() => setInviting(false)}
        onInvite={(body) => run(() => staffApi.inviteStaff(tenantId, body))} />

      {changing && (
        <ChangeRoleDialog member={changing} overview={overview} onClose={() => setChanging(null)}
          onSave={async (body) =>
            (await run(() => staffApi.changeStaffRole(tenantId, changing.assignmentId, body), `เปลี่ยนตำแหน่ง ${changing.name} แล้ว`)) !== undefined
          } />
      )}
    </>
  );
}

/** Same shape as the loaded page: a list panel with rows. */
export function StaffSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-28" />
      <Skeleton className="h-80" />
    </div>
  );
}
