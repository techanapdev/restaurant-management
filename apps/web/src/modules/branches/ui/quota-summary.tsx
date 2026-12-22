import { Card, Icon } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { BranchQuota } from "../schema";

/** "ใช้ 2 จาก 3 สาขา ตามแพ็กเกจ Growth", a meter, and why adding is blocked when full. */
export function QuotaSummary({ quota }: { quota: BranchQuota }) {
  const full = quota.used >= quota.limit;
  const pct = Math.min(100, Math.round((quota.used / Math.max(quota.limit, 1)) * 100));
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium text-stone-900">
          ใช้ <span className="tabular-nums">{quota.used}</span> จาก <span className="tabular-nums">{quota.limit}</span> สาขา
          <span className="font-normal text-stone-500"> ตามแพ็กเกจ {quota.plan}</span>
        </p>
        {!full && <p className="text-sm text-stone-500">เพิ่มได้อีก {quota.limit - quota.used} สาขา</p>}
      </div>
      <div
        role="meter"
        aria-label="จำนวนสาขาที่ใช้"
        aria-valuemin={0}
        aria-valuemax={quota.limit}
        aria-valuenow={quota.used}
        className="mt-3 h-2 overflow-hidden rounded-full bg-stone-100"
      >
        <div className={cn("h-full rounded-full", full ? "bg-amber-500" : "bg-brand-600")} style={{ width: `${pct}%` }} />
      </div>
      {full && (
        <p className="mt-3 flex items-start gap-2 text-sm text-amber-800">
          <Icon name="info" size={16} className="mt-0.5 shrink-0" />
          <span>
            ครบจำนวนสาขาของแพ็กเกจแล้ว จึงเพิ่มหรือเปิดสาขาเพิ่มไม่ได้ ติดต่อทีมงานเพื่อเพิ่มจำนวนสาขา
            หรือปิดสาขาที่ไม่ใช้แล้วก่อน (สาขาที่ปิดไม่นับ)
          </span>
        </p>
      )}
    </Card>
  );
}
