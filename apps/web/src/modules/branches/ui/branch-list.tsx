"use client";
import { Badge, Card, DropdownMenu, Icon, LinkButton } from "@/components/ui";
import type { BranchRow } from "../schema";

/** One row per branch: name, code, status, open work, a link in, and row actions. */
export function BranchList({ tenantId, branches, busy, canReopen, onEdit, onSetActive }: {
  tenantId: string;
  branches: BranchRow[];
  busy: boolean;
  /** False when the quota is full: reopening would be refused. */
  canReopen: boolean;
  onEdit: (branch: BranchRow) => void;
  onSetActive: (branch: BranchRow, active: boolean) => void;
}) {
  return (
    <Card>
      <ul className="divide-y divide-stone-100">
        {branches.map((b) => {
          const openWork = b.openTables + b.openBills;
          return (
            <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={b.active ? "font-medium text-stone-900" : "font-medium text-stone-500"}>{b.name}</span>
                  <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs text-stone-600">{b.code}</span>
                  {b.active ? <Badge tone="success" dot>เปิดใช้</Badge> : <Badge dot>ปิดอยู่</Badge>}
                </div>
                {(b.address || (b.active && openWork > 0)) && (
                  <p className="mt-1 text-sm text-stone-500">
                    {b.address}
                    {b.address && b.active && openWork > 0 && " · "}
                    {b.active && b.openTables > 0 && `โต๊ะเปิดอยู่ ${b.openTables}`}
                    {b.active && b.openTables > 0 && b.openBills > 0 && " · "}
                    {b.active && b.openBills > 0 && `บิลค้าง ${b.openBills}`}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1">
                {b.active && (
                  <LinkButton href={`/t/${tenantId}/b/${b.id}`} size="sm" variant="secondary">
                    เข้าสาขา
                    <Icon name="chevron-right" size={15} />
                  </LinkButton>
                )}
                <DropdownMenu
                  label={`ตัวเลือกเพิ่มเติม ${b.name}`}
                  triggerClassName="grid size-8 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 aria-expanded:bg-stone-100 pointer-coarse:size-11"
                  trigger={<Icon name="more" size={18} />}
                  items={[
                    { label: "แก้ไขชื่อและที่อยู่", icon: "edit", disabled: busy, onSelect: () => onEdit(b) },
                    { kind: "separator" },
                    b.active
                      ? { label: "ปิดสาขา", icon: "x", tone: "danger", disabled: busy, onSelect: () => onSetActive(b, false) }
                      : { label: canReopen ? "เปิดใช้อีกครั้ง" : "เปิดใช้อีกครั้ง (ครบจำนวนสาขาแล้ว)", icon: "refresh",
                          disabled: busy || !canReopen, onSelect: () => onSetActive(b, true) },
                  ]}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
