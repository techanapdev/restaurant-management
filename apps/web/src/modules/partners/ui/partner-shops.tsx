import { Badge, EmptyState } from "@/components/ui";
import { date, num } from "@/lib/format";
import type { PartnerShop } from "../schema";

const STATUS: Record<string, string> = { trial: "ทดลอง", active: "ใช้งาน", suspended: "ระงับ", closed: "ปิด" };

/** Shops this partner opened, including those we have since taken over. */
export function PartnerShops({ shops }: { shops: PartnerShop[] }) {
  if (shops.length === 0) return <EmptyState icon="store" title="ยังไม่มีร้าน">ร้านที่คนในทีมเปิดจะขึ้นที่นี่</EmptyState>;
  return (
    <ul className="divide-y divide-stone-200 border-t border-stone-200">
      {shops.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium text-stone-900">{s.name}</div>
            <div className="text-sm text-stone-600">
              {STATUS[s.status] ?? s.status} · {num(s.branches)} สาขา · เปิดเมื่อ {date(s.createdAt)}
              {s.managedBy === "platform" && " · ทีมเรารับช่วงดูแลแล้ว"}
            </div>
          </div>
          {!s.hasOwner && <Badge tone="warn">ยังไม่มีเจ้าของ</Badge>}
        </li>
      ))}
    </ul>
  );
}
