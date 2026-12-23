import Link from "next/link";
import { Badge, EmptyState, Icon } from "@/components/ui";
import { num } from "@/lib/format";
import type { PartnerSummary } from "../schema";

export function PartnerList({ partners, action }: { partners: PartnerSummary[]; action: React.ReactNode }) {
  if (partners.length === 0) {
    return <EmptyState icon="users" title="ยังไม่มีพาร์ตเนอร์" action={action}>เพิ่มทีมขายที่เปิดร้านให้ลูกค้า แล้วเชิญคนในทีม</EmptyState>;
  }
  return (
    <ul className="divide-y divide-stone-200 border-y border-stone-200">
      {partners.map((p) => (
        <li key={p.id}>
          <Link href={`/admin/partners/${p.id}`} className="flex min-h-14 items-center gap-3 py-3 hover:bg-stone-50">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-stone-900">{p.name}</span>
              <span className="text-sm text-stone-600">{num(p.shops)} ร้าน · {p.members === 0 ? "ยังไม่มีคนในทีม" : `${num(p.members)} คนในทีม`}</span>
            </span>
            {!p.active && <Badge tone="danger">ระงับอยู่</Badge>}
            <Icon name="chevron-right" size={18} className="text-stone-400" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
