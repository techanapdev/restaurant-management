import { Button } from "@/components/ui";
import { date, thb } from "@/lib/format";
import { PAYMENT_LABELS } from "../payment-methods";
import type { CreditNote } from "../schema";

/** Notes already issued on an invoice, each with a reprint. */
export function CreditNoteList({ notes, onPrint }: { notes: CreditNote[]; onPrint: (note: CreditNote) => void }) {
  return (
    <ul className="divide-y divide-stone-100 border-y border-stone-100">
      {notes.map((n) => (
        <li key={n.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          <div className="min-w-40 flex-1">
            <p className="font-mono text-sm text-stone-900">{n.number}</p>
            <p className="text-sm text-stone-600">{date(n.issued_at)} · {n.reason} · คืนโดย{PAYMENT_LABELS[n.refund_method]}</p>
          </div>
          <span className="font-medium tabular-nums">{thb(n.total)}</span>
          <Button size="sm" variant="secondary" onClick={() => onPrint(n)}>พิมพ์ซ้ำ</Button>
        </li>
      ))}
    </ul>
  );
}
