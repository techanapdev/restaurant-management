import { Avatar, Badge, EmptyState } from "@/components/ui";
import { formatThaiPhone } from "@rm/restaurant";
import { GENDER_LABEL } from "@rm/platform/segment";
import type { Customer } from "../schema";
import { MemberRequests } from "../member-requests";
import { AdjustPoints } from "./adjust-points";

const date = (iso: string) => new Date(iso).toLocaleDateString("th-TH", { dateStyle: "medium", timeZone: "Asia/Bangkok" });

/** A plain date: no time zone to shift it. */
const birthday = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("th-TH", { dateStyle: "medium", timeZone: "UTC" });

export function CustomerList({ customers, canAdjust = false }: { customers: Customer[]; canAdjust?: boolean }) {
  if (customers.length === 0) {
    return <EmptyState title="ยังไม่มีลูกค้า">ลูกค้าจะเข้ามาเมื่อเข้าร้านผ่าน LINE ของร้าน หรือเมื่อแคชเชียร์สมัครสมาชิกด้วยเบอร์โทรตอนเช็กบิล</EmptyState>;
  }
  return (
    <ul className="divide-y divide-stone-200 rounded-xl bg-white px-4 ring-1 ring-stone-200">
      {customers.map((c) => (
        <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
          <Avatar src={c.pictureUrl} name={c.displayName} decorative />
          <div className="min-w-0 flex-1 basis-48">
            <div className="flex flex-wrap items-center gap-2 font-medium">{c.displayName ?? "ไม่มีชื่อ"}{c.tier && <Badge tone="brand">{c.tier}</Badge>}</div>
            <div className="text-sm text-stone-500">
              {c.viaLine ? "LINE" : "หน้าร้าน"}{c.phone ? ` · ${formatThaiPhone(c.phone)}` : ""} · มาล่าสุด {date(c.lastSeenAt)}
            </div>
            {(c.birthday || c.gender || c.email) && (
              <div className="break-words text-sm text-stone-500">
                {[c.birthday && `เกิด ${birthday(c.birthday)}`, c.gender && GENDER_LABEL[c.gender], c.email].filter(Boolean).join(" · ")}
              </div>
            )}
            <div className="mt-1 flex flex-wrap gap-1.5">
              {c.privacyConsentedAt
                ? <Badge tone="success" title={`ยินยอมเมื่อ ${date(c.privacyConsentedAt)}`}>ยินยอมเก็บข้อมูล</Badge>
                : <Badge tone="warn">ยังไม่ได้ขอความยินยอม</Badge>}
              {c.marketingConsentAt && <Badge tone="info">รับข่าวสาร</Badge>}
            </div>
          </div>
          <div className="ml-13 mr-auto sm:ml-0 sm:mr-0 sm:text-right">
            <div className="font-semibold tabular-nums">{c.points.toLocaleString("th-TH")} <span className="text-xs font-normal text-stone-500">แต้ม</span></div>
            <div className="hidden text-xs text-stone-400 sm:block">สมาชิกตั้งแต่ {date(c.firstSeenAt)}</div>
          </div>
          {canAdjust && <AdjustPoints customerId={c.id} name={c.displayName ?? "สมาชิก"} points={c.points} />}
          {canAdjust && <MemberRequests customerId={c.id} name={c.displayName ?? "สมาชิก"} />}
        </li>
      ))}
    </ul>
  );
}
