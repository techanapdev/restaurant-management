import Link from "next/link";
import { Icon } from "@/components/ui";
import type { TrialStatus } from "../server/signup-service";
import { trialDaysLeft } from "../server/signup-service";

/** On the owner dashboard while the shop is on a free trial: days left and where to see the plan. */
export function TrialBanner({ tenantId, trial }: { tenantId: string; trial: TrialStatus }) {
  if (trial.status !== "trial" || !trial.trialEndsAt) return null;
  const left = trialDaysLeft(trial.trialEndsAt);
  const ended = left === 0;
  return (
    <Link
      href={`/t/${tenantId}/plan`}
      className={
        ended
          ? "flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 hover:bg-red-100"
          : "flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900 hover:bg-brand-100"
      }
    >
      <Icon name="clock" className={ended ? "text-red-600" : "text-brand-700"} />
      <span className="flex-1">
        {ended ? "ครบกำหนดทดลองใช้แล้ว ยังใช้งานได้ตามปกติ ทีมงานจะติดต่อเรื่องชำระเงิน" : `ทดลองใช้ฟรี เหลืออีก ${left} วัน`}
        {trial.planName && <span className="text-stone-600"> · แพ็กเกจ {trial.planName}</span>}
      </span>
      <span className="hidden font-medium sm:inline">ดูแพ็กเกจ</span>
      <Icon name="chevron-right" />
    </Link>
  );
}
