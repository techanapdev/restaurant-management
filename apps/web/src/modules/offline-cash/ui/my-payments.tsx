import { formatTHB, type StoredOfflinePayment } from "@rm/restaurant";
import { Button } from "@/components/ui";
import { time } from "@/lib/format";

const STATE_TEXT: Record<Exclude<StoredOfflinePayment["state"], "settled">, string> = {
  waiting: "รอส่ง",
  failed: "ส่งไม่ได้",
  review: "ส่งแล้ว ผู้จัดการต้องตรวจ",
};

/** What this person took offline on this device. No sum: staff don't see sales totals. */
export function MyPayments({ mine, others, canSend, sending, onRetry, onDismiss }: {
  mine: StoredOfflinePayment[];
  /** How many unsent ones belong to someone else. */
  others: number;
  canSend: boolean;
  sending: boolean;
  onRetry: () => void;
  onDismiss: (id: string) => void;
}) {
  const open = mine.flatMap((p) => (p.state === "settled" ? [] : [{ ...p, state: p.state }]));
  if (open.length === 0 && others === 0) return null;
  const unsent = others > 0 || open.some((p) => p.state !== "review");
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">เงินสดที่รับไว้ในเครื่องนี้</h2>
        {canSend && unsent && <Button size="sm" variant="secondary" loading={sending} onClick={onRetry}>ส่งเดี๋ยวนี้</Button>}
      </div>
      {open.length > 0 && (
        <ul className="divide-y divide-stone-200 border-y border-stone-200">
          {open.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span>
                <span className="block font-medium">{p.label} · {time(p.takenAt)}</span>
                <span className={p.state === "failed" ? "text-red-700" : "text-amber-800"}>{STATE_TEXT[p.state]}{p.problem ? `: ${p.problem}` : ""}</span>
              </span>
              <span className="flex items-center gap-2">
                <span className="tabular-nums">{formatTHB(p.total)}</span>
                {p.state === "review" && <Button size="sm" variant="ghost" onClick={() => onDismiss(p.id)}>รับทราบ</Button>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {others > 0 && <p className="text-sm text-stone-600">มีของพนักงานคนอื่นรอส่งอีก {others} รายการ</p>}
      {unsent && <p className="text-sm text-stone-600">อย่าล้างข้อมูลเบราว์เซอร์จนกว่าจะส่งครบ รายการจะหายไป</p>}
    </section>
  );
}
