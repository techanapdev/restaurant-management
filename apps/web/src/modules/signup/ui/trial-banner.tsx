import Link from "next/link";
import { paidState } from "@rm/platform/billing";
import { Icon } from "@/components/ui";
import type { TrialStatus } from "../server/signup-service";
import { trialDaysLeft } from "../server/signup-service";

/** What the owner should know about paying, or null: trial days left, a month about to end, or a locked shop. */
function notice(t: TrialStatus): { text: string; urgent: boolean } | null {
  if (t.status === "trial" && t.trialEndsAt) {
    const left = trialDaysLeft(t.trialEndsAt, t.asOf);
    return left === 0
      ? { text: "ครบกำหนดทดลองใช้แล้ว ดูข้อมูลได้ แต่เปิดบิลใหม่ไม่ได้จนกว่าจะชำระค่าแพ็กเกจ", urgent: true }
      : { text: `ทดลองใช้ฟรี เหลืออีก ${left} วัน`, urgent: false };
  }
  if (t.status !== "active") return null;
  const paid = paidState(t.paidUntil, t.asOf);
  if (paid.kind === "locked") return { text: "ค่าแพ็กเกจเลยกำหนดชำระ ดูข้อมูลได้ แต่เปิดบิลใหม่ไม่ได้จนกว่าจะชำระ", urgent: true };
  if (paid.kind === "grace") return { text: `ค่าแพ็กเกจครบกำหนดแล้ว ชำระภายใน ${paid.daysLeft} วันเพื่อให้เปิดบิลได้ต่อ`, urgent: true };
  if (paid.kind === "due_soon") return { text: `เดือนที่จ่ายไว้เหลืออีก ${paid.daysLeft} วัน`, urgent: false };
  return null;
}

/** On the owner dashboard while something about paying needs attention; links to the plan page. */
export function TrialBanner({ tenantId, trial }: { tenantId: string; trial: TrialStatus }) {
  const n = notice(trial);
  if (!n) return null;
  return (
    <Link
      href={`/t/${tenantId}/plan`}
      className={
        n.urgent
          ? "flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 hover:bg-red-100"
          : "flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900 hover:bg-brand-100"
      }
    >
      <Icon name="clock" className={n.urgent ? "text-red-600" : "text-brand-700"} />
      <span className="flex-1">
        {n.text}
        {trial.planName && <span className="text-stone-600"> · แพ็กเกจ {trial.planName}</span>}
      </span>
      <span className="hidden font-medium sm:inline">ดูแพ็กเกจ</span>
      <Icon name="chevron-right" />
    </Link>
  );
}
