"use client";
import { Badge, Button, DropdownMenu, EmptyState, Icon } from "@/components/ui";
import { date, num } from "@/lib/format";
import { SUPPORT_DAYS } from "../constants";
import type { SupportAccess } from "../schema";

/** Everyone the owner has let in, live ones first. */
export function SupportAccessList({ list, busy, onRenew, onRevoke }: {
  list: SupportAccess[];
  busy: boolean;
  onRenew: (g: SupportAccess, days: number) => void;
  onRevoke: (g: SupportAccess) => void;
}) {
  if (list.length === 0) return <EmptyState icon="users" title="ยังไม่เคยให้สิทธิ์ใคร">เมื่อคุณให้สิทธิ์ จะเห็นที่นี่ว่าใครเข้าได้ถึงวันไหน</EmptyState>;
  return (
    <ul className="divide-y divide-stone-200 border-t border-stone-200">
      {list.map((g) => (
        <li key={g.id} className="flex flex-wrap items-center gap-3 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{g.userName}</span>
              <span className="text-sm text-stone-600">{g.organisation}</span>
              {g.active ? <Badge tone="success">ใช้งานได้</Badge> : <Badge>สิ้นสุดแล้ว</Badge>}
            </div>
            <div className="mt-1 break-words text-sm text-stone-600">
              {g.roleName} · {date(g.startsAt)} – {date(g.revokedAt ?? g.expiresAt)}{g.revokedAt ? " (ยกเลิก)" : ""} · {g.reason}
            </div>
            <div className="text-sm text-stone-600">แก้ไขข้อมูลร้านไป {num(g.changes)} รายการในนามสิทธิ์นี้</div>
          </div>
          <div className="flex gap-2">
            {g.renewable && (
              <DropdownMenu
                trigger={<>{g.active ? "ต่ออายุ" : "ให้สิทธิ์อีก"}<Icon name="chevron-down" size={16} /></>}
                triggerClassName="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 text-sm font-medium text-stone-800 hover:bg-stone-50 pointer-coarse:h-11"
                items={SUPPORT_DAYS.map((d) => ({ label: `${d} วันนับจากตอนนี้`, disabled: busy, onSelect: () => onRenew(g, d) }))} />
            )}
            {g.active && <Button size="sm" variant="ghost" disabled={busy} onClick={() => onRevoke(g)}>ยกเลิกสิทธิ์</Button>}
          </div>
        </li>
      ))}
    </ul>
  );
}
