import { Avatar, EmptyState } from "@/components/ui";
import type { Customer } from "../schema";

const date = (iso: string) => new Date(iso).toLocaleDateString("th-TH", { dateStyle: "medium", timeZone: "Asia/Bangkok" });

export function CustomerList({ customers }: { customers: Customer[] }) {
  if (customers.length === 0) {
    return <EmptyState title="ยังไม่มีลูกค้า">ลูกค้าจะเข้ามาเมื่อเข้าร้านผ่าน LINE ของร้าน</EmptyState>;
  }
  return (
    <ul className="divide-y divide-stone-200 rounded-xl bg-white px-4 ring-1 ring-stone-200">
      {customers.map((c) => (
        <li key={c.id} className="flex items-center gap-3 py-3">
          <Avatar src={c.pictureUrl} name={c.displayName} decorative />
          <div className="min-w-0 flex-1">
            <div className="font-medium">{c.displayName ?? "ไม่มีชื่อ"}</div>
            <div className="text-sm text-stone-500">
              {c.viaLine ? "LINE" : "หน้าร้าน"}{c.phone ? ` · ${c.phone}` : ""} · มาล่าสุด {date(c.lastSeenAt)}
            </div>
          </div>
          <span className="text-xs text-stone-400">สมาชิกตั้งแต่ {date(c.firstSeenAt)}</span>
        </li>
      ))}
    </ul>
  );
}
