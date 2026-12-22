"use client";
import { DropdownMenu, Icon } from "@/components/ui";

/** Row menu for a member's data requests: a copy of their data, or erase them. */
export function MemberRequestMenu({ name, busy, onExport, onErase }: {
  name: string;
  busy: "export" | "erase" | null;
  onExport: () => void;
  onErase: () => void;
}) {
  return (
    <DropdownMenu
      label={`คำขอข้อมูลของ ${name}`}
      triggerClassName="grid size-8 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 aria-expanded:bg-stone-100 disabled:opacity-50 pointer-coarse:size-11"
      trigger={busy ? <Icon name="refresh" size={18} className="animate-spin" label="กำลังทำรายการ" /> : <Icon name="more" size={18} />}
      items={[
        { kind: "label", label: "ลูกค้าขอข้อมูลของตัวเอง" },
        { label: busy === "export" ? "กำลังเตรียมไฟล์…" : "ดาวน์โหลดข้อมูล (JSON)", icon: "copy", disabled: busy !== null, onSelect: onExport },
        { kind: "separator" },
        { label: "ลบข้อมูลสมาชิก", icon: "trash", tone: "danger", disabled: busy !== null, onSelect: onErase },
      ]}
    />
  );
}
