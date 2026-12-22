import { Avatar, EmptyState } from "@/components/ui";
import { formatThaiPhone } from "@rm/restaurant";
import type { Customer } from "../schema";
import { AdjustPoints } from "./adjust-points";

const date = (iso: string) => new Date(iso).toLocaleDateString("th-TH", { dateStyle: "medium", timeZone: "Asia/Bangkok" });

export function CustomerList({ customers, canAdjust = false }: { customers: Customer[]; canAdjust?: boolean }) {
  if (customers.length === 0) {
    return <EmptyState title="ยังไม่มีลูกค้า">ลูกค้าจะเข้ามาเมื่อเข้าร้านผ่าน LINE ของร้าน หรือเมื่อแคชเชียร์สมัครสมาชิกด้วยเบอร์โทรตอนเช็กบิล</EmptyState>;
  }
  return (
    <ul className="divide-y divide-stone-200 rounded-xl bg-white px-4 ring-1 ring-stone-200">
      {customers.map((c) => (
        <li key={c.id} className="flex items-center gap-3 py-3">
          <Avatar src={c.pictureUrl} name={c.displayName} decorative />
          <div className="min-w-0 flex-1">
            <div className="font-medium">{c.displayName ?? "ไม่มีชื่อ"}</div>
            <div className="text-sm text-stone-500">
              {c.viaLine ? "LINE" : "หน้าร้าน"}{c.phone ? ` · ${formatThaiPhone(c.phone)}` : ""} · มาล่าสุด {date(c.lastSeenAt)}
            </div>
          </div>
          <div className="text-right">
            <div className="font-semibold tabular-nums">{c.points.toLocaleString("th-TH")} <span className="text-xs font-normal text-stone-500">แต้ม</span></div>
            <div className="hidden text-xs text-stone-400 sm:block">สมาชิกตั้งแต่ {date(c.firstSeenAt)}</div>
          </div>
          {canAdjust && <AdjustPoints customerId={c.id} name={c.displayName ?? "สมาชิก"} points={c.points} />}
        </li>
      ))}
    </ul>
  );
}
