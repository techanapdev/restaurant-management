"use client";
import { baht } from "@rm/restaurant";
import { Dialog, ErrorNotice, Skeleton } from "@/components/ui";
import { thb } from "@/lib/format";
import { useCreditNotes } from "./hooks/use-credit-notes";
import { CreditNoteForm } from "./ui/credit-note-form";
import { CreditNoteList } from "./ui/credit-note-list";

/** Credit notes on one invoiced bill: those issued (reprint), and a new one for managers while the day is open. */
export function CreditNotesDialog({ billId, canIssue, onClose, onIssued }: {
  billId: string;
  canIssue: boolean;
  onClose: () => void;
  /** The day's totals changed. */
  onIssued: () => void;
}) {
  const { data, loadError, reload, failure, busy, issue, print } = useCreditNotes(billId, onIssued);
  const invoice = data && {
    total: baht(data.invoice.total), vat: baht(data.invoice.vat),
    credited: data.notes.reduce((sum, n) => sum + baht(n.total), 0),
  };
  const left = invoice ? invoice.total - invoice.credited : 0;
  return (
    <Dialog open title="ใบลดหนี้" onClose={() => !busy && onClose()}
      description={data ? `ใบกำกับภาษี ${data.invoice.number} · ${data.invoice.buyerName} · ${thb(data.invoice.total)}` : undefined}>
      {!data || !invoice ? (loadError ? <ErrorNotice message={loadError} onRetry={reload} /> : <Skeleton className="h-48" />) : (
        <div className="space-y-5">
          {data.notes.length > 0 && <CreditNoteList notes={data.notes} onPrint={(n) => void print(n)} />}
          {left <= 0 ? <p className="text-sm text-stone-600">ลดหนี้ครบทั้งใบกำกับภาษีแล้ว</p>
            : canIssue && <CreditNoteForm key={data.notes.length} invoice={invoice} busy={busy} error={failure} onIssue={issue} />}
          {data.notes.length === 0 && !canIssue && <p className="text-sm text-stone-600">ยังไม่มีใบลดหนี้</p>}
        </div>
      )}
    </Dialog>
  );
}
