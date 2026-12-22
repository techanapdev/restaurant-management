import { Avatar, Badge, DropdownMenu, EmptyState, Icon } from "@/components/ui";
import { time } from "@/lib/format";
import type { StaffMember } from "../schema";

/** Current staff and their roles. One row per role, so a person with two roles shows twice. */
export function StaffList({ staff, onChangeRole, onRemove }: {
  staff: StaffMember[];
  onChangeRole: (member: StaffMember) => void;
  onRemove: (member: StaffMember) => void;
}) {
  if (staff.length === 0) {
    return <EmptyState icon="users" title="ยังไม่มีพนักงาน">กด “เชิญพนักงาน” เพื่อส่งลิงก์ให้คนแรก</EmptyState>;
  }
  return (
    <ul className="divide-y divide-stone-100">
      {staff.map((m) => (
        <li key={m.assignmentId} className="flex items-center gap-3 py-3">
          <Avatar src={null} name={m.name} decorative />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-medium text-stone-900">{m.name}</span>
              {m.isMe && <Badge tone="info">คุณ</Badge>}
              {m.pinLogin && <Badge>เข้าด้วย PIN</Badge>}
              {m.loan && m.endsAt && <Badge tone="warn">ยืมตัวถึง {time(m.endsAt)} น.</Badge>}
            </p>
            {m.email && <p className="truncate text-sm text-stone-500">{m.email}</p>}
            <p className="text-sm text-stone-600 sm:hidden">{m.roleName} · {m.branchName ?? "ทั้งร้าน"}</p>
          </div>
          <div className="hidden min-w-0 text-right text-sm sm:block">
            <p className="font-medium text-stone-800">{m.roleName}</p>
            <p className="text-stone-500">{m.branchName ?? "ทั้งร้าน"}</p>
          </div>
          {m.canManage ? (
            <DropdownMenu label={`จัดการ ${m.name}`}
              trigger={<Icon name="more" size={18} />}
              triggerClassName="grid size-9 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 pointer-coarse:size-11"
              items={[
                { label: "เปลี่ยนตำแหน่งหรือสาขา", icon: "edit", onSelect: () => onChangeRole(m) },
                { label: "เอาออกจากตำแหน่งนี้", icon: "trash", tone: "danger", onSelect: () => onRemove(m) },
              ]} />
          ) : (
            <span className="size-9 pointer-coarse:size-11" aria-hidden />
          )}
        </li>
      ))}
    </ul>
  );
}
