import Link from "next/link";
import { daysBetween, dueState, isRunning, shopFlags } from "@rm/platform/partners";
import { Badge, Button } from "@/components/ui";
import { date, num, thb } from "@/lib/format";
import type { PartnerShop } from "../schema";

/** One shop: who to call about what, and its next round. */
export function ShopRow({ shop: s, historyHref, today, busy, onBilling, onReceived }: {
  shop: PartnerShop;
  historyHref: string;
  today: string;
  busy: boolean;
  onBilling: () => void;
  onReceived: () => void;
}) {
  const flags = shopFlags(s, today);
  const running = isRunning(s);
  const state = dueState(s, today);
  const days = s.billing ? daysBetween(today, s.billing.dueOn) : 0;
  return (
    <li className="grid gap-x-6 gap-y-3 py-4 md:grid-cols-[minmax(0,1fr)_14rem_13rem] md:items-center">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-medium text-stone-900">
          {s.name}
          {!running && <Badge>{s.status === "closed" ? "ปิดแล้ว" : "ระงับอยู่"}</Badge>}
          {flags.includes("owner") && <Badge tone="warn">เจ้าของยังไม่รับคำเชิญ</Badge>}
          {flags.includes("quiet") && <Badge tone="warn">{s.lastUsedOn ? "ไม่ได้ใช้เกิน 7 วัน" : "ยังไม่เริ่มใช้"}</Badge>}
          {flags.includes("full") && <Badge tone="info">สาขาเต็มแพ็กเกจ</Badge>}
        </p>
        <p className="text-sm text-stone-600">
          {s.plan} · {num(s.branches)}/{num(s.branchQuota)} สาขา · {s.lastUsedOn ? `ใช้ล่าสุด ${date(s.lastUsedOn)}` : "ยังไม่มีออร์เดอร์"}
        </p>
        {s.accessUntil && <Link href={`/t/${s.id}`} className="inline-flex min-h-11 items-center text-sm font-medium text-brand-800 hover:underline">ตั้งค่าร้าน (ถึง {date(s.accessUntil)})</Link>}
      </div>
      <div className="text-sm">
        {s.billing ? (
          <>
            <p className="flex flex-wrap items-center gap-2 text-stone-900">
              {date(s.billing.dueOn)}
              {running && state === "late" && <Badge tone="danger">เลยกำหนด {num(-days)} วัน</Badge>}
              {running && state === "soon" && <Badge tone="warn">{days === 0 ? "วันนี้" : `อีก ${num(days)} วัน`}</Badge>}
            </p>
            <p className="text-stone-600">{thb(s.billing.fee)} ต่อ{s.billing.cycle === "yearly" ? "ปี" : "เดือน"}{s.billing.lastPaidAt && ` · รับล่าสุด ${date(s.billing.lastPaidAt)}`}</p>
            {s.billing.lastPaidAt && <Link href={historyHref} className="inline-flex min-h-11 items-center font-medium text-brand-800 hover:underline">ดูประวัติรับเงิน</Link>}
          </>
        ) : <p className="text-stone-500">ยังไม่ได้ตั้งรอบบิล</p>}
      </div>
      <div className="flex flex-wrap gap-2 md:justify-end">
        {running && s.billing && days <= 30 && <Button size="sm" disabled={busy} onClick={onReceived}>รับเงินแล้ว</Button>}
        <Button size="sm" variant="secondary" disabled={busy} onClick={onBilling}>{s.billing ? "แก้รอบบิล" : "ตั้งรอบบิล"}</Button>
      </div>
    </li>
  );
}
