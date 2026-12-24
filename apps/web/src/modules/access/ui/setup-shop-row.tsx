import Link from "next/link";
import { CopyLink } from "@/components/copy-link";
import { Badge, Button } from "@/components/ui";
import { date } from "@/lib/format";
import { invitationPath } from "../invitation-path";
import type { SetupShop } from "../schema";

const STATE = {
  open: { label: "รอเจ้าของตอบรับ", tone: "warn" },
  accepted: { label: "เจ้าของรับแล้ว", tone: "success" },
  expired: { label: "คำเชิญหมดอายุ", tone: "danger" },
} as const;

/** One shop: where the owner's invitation stands, and the next thing the setup team can do. */
export function SetupShopRow({ shop: s, typeName, onReissue, onAsk }: {
  shop: SetupShop;
  typeName: string;
  onReissue: () => void;
  onAsk: () => void;
}) {
  const state = STATE[s.invitationStatus];
  const accepted = s.invitationStatus === "accepted";
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <div className="min-w-56 flex-1">
        <div className="font-medium text-stone-900">{s.tenantName}</div>
        <div className="break-words text-sm text-stone-600">
          {[typeName, s.partnerName, s.ownerEmail && `เจ้าของ ${s.ownerEmail}`,
            s.invitationStatus === "open" && s.invitationExpiresAt && `ลิงก์ใช้ได้ถึง ${date(s.invitationExpiresAt)}`].filter(Boolean).join(" · ")}
        </div>
      </div>
      <Badge tone={state.tone}>{state.label}</Badge>
      {s.invitationToken && <CopyLink path={invitationPath(s.invitationToken)} />}
      {s.canReissue && <Button size="sm" variant="secondary" onClick={onReissue}>ออกลิงก์ใหม่</Button>}
      {s.accessUntil ? (
        <>
          <Link href={`/setup/import/${s.tenantId}`} className="flex min-h-11 items-center text-sm font-medium text-brand-800 hover:underline">
            นำเข้าข้อมูล
          </Link>
          <Link href={`/t/${s.tenantId}`} className="flex min-h-11 items-center text-sm font-medium text-brand-800 hover:underline">
            ตั้งค่าร้าน (ถึง {date(s.accessUntil)})
          </Link>
        </>
      ) : accepted && s.accessRequest === "pending" ? (
        <span className="text-sm text-stone-600">ขอสิทธิ์แล้ว รอเจ้าของตอบ</span>
      ) : accepted && (
        <>
          {s.accessRequest === "declined" && <span className="text-sm text-stone-600">เจ้าของไม่อนุญาตคำขอล่าสุด</span>}
          <Button size="sm" variant="secondary" onClick={onAsk}>ขอสิทธิ์เข้าร้าน</Button>
        </>
      )}
    </li>
  );
}
