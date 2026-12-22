import { loanPhase, TRANSFER_KIND_TH, TRANSFER_STATUS_TH } from "@rm/platform/staff-transfers";
import { Badge, Button, Icon } from "@/components/ui";
import { date } from "@/lib/format";
import type { StaffTransfer, TransferStatus } from "../schema";

const STATUS_TONE: Record<TransferStatus, "warn" | "success" | "danger" | "neutral"> = {
  pending: "warn",
  approved: "success",
  rejected: "danger",
  cancelled: "neutral",
};

const PHASE_TH = { upcoming: "ยังไม่เริ่ม", active: "กำลังยืมตัว", ended: "ครบกำหนดแล้ว" } as const;

/** One move or loan: who, from where to where, when, and the actions I may take. */
export function TransferCard({ transfer: t, today, busy, onApprove, onReject, onCancel }: {
  transfer: StaffTransfer;
  today: string;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
  onCancel: () => void;
}) {
  const phase = t.kind === "loan" && t.status === "approved" && t.startsOn && t.endsOn ? loanPhase(t.startsOn, t.endsOn, today) : null;
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-3 py-4">
      <div className="min-w-0 flex-1 basis-72">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-stone-900">{t.userName}</span>
          <span className="text-sm text-stone-500">{t.roleName}</span>
          <Badge tone={t.kind === "loan" ? "info" : "brand"}>{TRANSFER_KIND_TH[t.kind]}</Badge>
          <Badge tone={STATUS_TONE[t.status]} dot>{TRANSFER_STATUS_TH[t.status]}</Badge>
          {phase && <Badge tone={phase === "active" ? "success" : "neutral"}>{PHASE_TH[phase]}</Badge>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-stone-700">
          <span>{t.fromBranchName}</span>
          <Icon name="chevron-right" size={14} className="text-stone-400" />
          <span>{t.toBranchName}</span>
          {t.kind === "loan" && t.startsOn && t.endsOn && (
            <span className="text-stone-500">
              · {t.startsOn === t.endsOn ? date(t.startsOn) : `${date(t.startsOn)} – ${date(t.endsOn)}`}
            </span>
          )}
        </div>
        {t.note && <p className="mt-1 text-sm text-stone-600">“{t.note}”</p>}
        <p className="mt-1 text-xs text-stone-500">
          ขอโดย {t.requestedByName} · {date(t.requestedAt)}
          {t.decidedAt && t.decidedByName && ` · ${t.status === "cancelled" ? "ยกเลิก" : "ตัดสิน"}โดย ${t.decidedByName} ${date(t.decidedAt)}`}
        </p>
        {t.decisionNote && <p className="mt-1 text-sm text-stone-600">เหตุผล: {t.decisionNote}</p>}
      </div>
      {(t.canDecide || t.canCancel) && (
        <div className="flex flex-wrap gap-2">
          {t.canDecide && (
            <>
              <Button size="sm" variant="secondary" disabled={busy} onClick={onReject}>ไม่อนุมัติ</Button>
              <Button size="sm" disabled={busy} onClick={onApprove}>อนุมัติ</Button>
            </>
          )}
          {t.canCancel && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}>ยกเลิกคำขอ</Button>
          )}
        </div>
      )}
    </li>
  );
}
