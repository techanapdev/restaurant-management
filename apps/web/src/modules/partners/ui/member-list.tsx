import { Badge, Button, EmptyState } from "@/components/ui";
import { date, num } from "@/lib/format";
import type { PartnerDetail, PartnerMember } from "../schema";

export function MemberList({ members, invitations, busy, onRemove, onRevoke }: {
  members: PartnerMember[];
  invitations: PartnerDetail["invitations"];
  busy: boolean;
  onRemove: (m: PartnerMember) => void;
  onRevoke: (invitationId: string) => void;
}) {
  if (members.length === 0 && invitations.length === 0) {
    return <EmptyState icon="users" title="ยังไม่มีคนในทีม">เพิ่มด้วยอีเมลด้านบน คำขอจากร้านจะมาที่ทีมเราจนกว่าจะมีคน</EmptyState>;
  }
  return (
    <ul className="divide-y divide-stone-200 border-t border-stone-200">
      {members.map((m) => (
        <li key={m.userId} className="flex flex-wrap items-center gap-3 py-3">
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium text-stone-900">{m.name}</div>
            <div className="break-words text-sm text-stone-600">
              {m.email} · เข้าทีม {date(m.since)}{m.shopsOpen > 0 && ` · มีสิทธิ์เข้า ${num(m.shopsOpen)} ร้าน`}
            </div>
          </div>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => onRemove(m)}>เอาออกจากทีม</Button>
        </li>
      ))}
      {invitations.map((i) => (
        <li key={i.id} className="flex flex-wrap items-center gap-3 py-3">
          <div className="min-w-0 flex-1">
            <div className="truncate text-stone-700">{i.email}</div>
            <div className="text-sm text-stone-600">{i.expired ? "หมดอายุเมื่อ" : "ลิงก์ใช้ได้ถึง"} {date(i.expiresAt)}</div>
          </div>
          <Badge tone={i.expired ? "danger" : "warn"}>{i.expired ? "คำเชิญหมดอายุ" : "รอตอบรับ"}</Badge>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => onRevoke(i.id)}>ยกเลิกคำเชิญ</Button>
        </li>
      ))}
    </ul>
  );
}
