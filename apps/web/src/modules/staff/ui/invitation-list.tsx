import { Badge, Button, EmptyState } from "@/components/ui";
import { date } from "@/lib/format";
import { invitationPath } from "@/modules/access/invitation-path";
import type { StaffInvitation } from "../schema";
import { CopyButton } from "./copy-button";

/** Invitations not accepted yet: copy the link again, or cancel it. */
export function InvitationList({ invitations, busy, onRevoke }: {
  invitations: StaffInvitation[];
  busy: boolean;
  onRevoke: (invitation: StaffInvitation) => void;
}) {
  if (invitations.length === 0) {
    return <EmptyState icon="clock" title="ไม่มีคำเชิญที่รอตอบรับ" />;
  }
  return (
    <ul className="divide-y divide-stone-100">
      {invitations.map((i) => (
        <li key={i.id} className="flex flex-wrap items-center gap-3 py-3">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2">
              <span className="truncate font-medium text-stone-900">{i.email}</span>
              {i.expired ? <Badge tone="danger">หมดอายุแล้ว</Badge> : <Badge tone="warn" dot>รอตอบรับ</Badge>}
            </p>
            <p className="text-sm text-stone-600">
              {i.roleName} · {i.branchName ?? "ทั้งร้าน"}
              <span className="text-stone-500">
                {" · "}{i.expired ? `หมดอายุ ${date(i.expiresAt)}` : `ใช้ได้ถึง ${date(i.expiresAt)}`}
                {i.invitedByName ? ` · เชิญโดย ${i.invitedByName}` : ""}
              </span>
            </p>
          </div>
          <div className="flex gap-2">
            {!i.expired && <CopyButton path={invitationPath(i.token)} label="คัดลอกลิงก์" />}
            <Button size="sm" variant="ghost" className="text-red-700!" disabled={busy} onClick={() => onRevoke(i)}>
              {i.expired ? "ลบ" : "ยกเลิกคำเชิญ"}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
