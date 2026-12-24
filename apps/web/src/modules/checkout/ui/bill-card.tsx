import { Badge, Button, Card, Stepper } from "@/components/ui";
import { cn } from "@/lib/cn";
import { thb } from "@/lib/format";
import type { Bill, BillLine } from "../schema";

export interface BillCardProps {
  bill: Bill;
  title: string;
  vatMode: "none" | "inclusive" | "exclusive";
  active: boolean;
  /** Picking lines to move: the chosen quantity per line. */
  picking: ReadonlyMap<string, number> | null;
  busy: boolean;
  canMerge: boolean;
  /** The shop can issue full tax invoices. */
  taxInvoices: boolean;
  onPick: (line: BillLine, qty: number) => void;
  onSelect: () => void;
  onSplit: () => void;
  onStartMove: () => void;
  onMerge: () => void;
  onDiscount: () => void;
  onPrint: () => void;
  onTaxInvoice: () => void;
  /** Show the customer their rating code; absent when the branch doesn't ask for ratings. */
  onFeedback?: () => void;
  /** Cancel a paid bill; absent when this user may not. */
  onVoid?: () => void;
}

const fmtQty = (q: number) => (Number.isInteger(q) ? String(q) : q.toFixed(3).replace(/0+$/, ""));

export function BillCard({ bill, title, vatMode, active, picking, busy, canMerge, taxInvoices, onPick, onSelect, onSplit, onStartMove, onMerge, onDiscount, onPrint, onTaxInvoice, onFeedback, onVoid }: BillCardProps) {
  const unpaid = bill.status === "open" && bill.paid === 0 && bill.pending === 0;
  const due = Math.max(0, bill.total - bill.paid);
  // A single line of quantity 1 cannot be split off: it would leave the bill empty.
  const canMove = bill.lines.length > 1 || Number(bill.lines[0]?.qty ?? 0) > 1;

  return (
    <Card className={cn("space-y-3 p-4", active && "border-brand-700")}>
      <header className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{title}</h3>
        {bill.status === "paid" ? <Badge tone="success">ชำระแล้ว</Badge>
          : bill.pending > 0 ? <Badge tone="warn">รอยืนยัน {thb(bill.pending)}</Badge>
          : <Badge>ค้างชำระ {thb(due)}</Badge>}
      </header>

      <ul className="divide-y divide-stone-100 text-sm">
        {bill.lines.map((l) => {
          const pickedQty = picking?.get(l.id) ?? 0;
          const wholeOnly = !Number.isInteger(Number(l.qty)) || Number(l.qty) === 1;
          return (
            <li key={l.id} className="flex items-center gap-2 py-1.5">
              {picking && (
                wholeOnly ? (
                  <input type="checkbox" aria-label={`แยก ${l.description}`} checked={pickedQty > 0}
                    onChange={(e) => onPick(l, e.target.checked ? Number(l.qty) : 0)} />
                ) : (
                  <Stepper label={l.description} value={pickedQty} max={Number(l.qty)} onChange={(q) => onPick(l, q)} />
                )
              )}
              <span className="w-10 shrink-0 tabular-nums text-stone-500">{fmtQty(Number(l.qty))}×</span>
              <span className="min-w-0 flex-1">{l.description}</span>
              <span className="tabular-nums">{thb(l.amount)}</span>
            </li>
          );
        })}
      </ul>

      <dl className="space-y-0.5 border-t border-stone-200 pt-2 text-sm">
        <Row label="รวม" value={bill.subtotal} />
        {bill.discount - bill.pointsDiscount > 0 && (
          <Row label={`ส่วนลด${bill.discountReason ? ` (${bill.discountReason})` : ""}`} value={-(bill.discount - bill.pointsDiscount)} />
        )}
        {bill.pointsDiscount > 0 && <Row label={`ใช้แต้ม ${bill.pointsRedeemed.toLocaleString("th-TH")} แต้ม`} value={-bill.pointsDiscount} />}
        {bill.serviceCharge > 0 && <Row label="ค่าบริการ" value={bill.serviceCharge} />}
        {bill.vat > 0 && <Row label={vatMode === "inclusive" ? "VAT (รวมในราคาแล้ว)" : "VAT"} value={bill.vat} muted={vatMode === "inclusive"} />}
        <div className="flex justify-between text-lg font-semibold">
          <dt>ยอดสุทธิ</dt>
          <dd className="tabular-nums">{thb(bill.total)}</dd>
        </div>
        {bill.paid > 0 && <Row label="ชำระแล้ว" value={bill.paid} />}
      </dl>

      {!picking && (
        <div className="flex flex-wrap gap-2">
          {bill.status === "open" && (
            <Button size="sm" variant={active ? "primary" : "secondary"} onClick={onSelect}>รับชำระ</Button>
          )}
          {unpaid && (
            <>
              <Button size="sm" variant="secondary" disabled={busy} onClick={onSplit}>หารเท่ากัน</Button>
              <Button size="sm" variant="secondary" disabled={busy || !canMove} onClick={onStartMove}>แยกรายการ</Button>
              {canMerge && <Button size="sm" variant="secondary" disabled={busy} onClick={onMerge}>รวมกับบิลแรก</Button>}
              <Button size="sm" variant="ghost" disabled={busy} onClick={onDiscount}>ส่วนลด</Button>
            </>
          )}
          <Button size="sm" variant="ghost" onClick={onPrint}>พิมพ์ใบเสร็จ</Button>
          {bill.status === "paid" && onFeedback && <Button size="sm" variant="ghost" onClick={onFeedback}>QR ให้คะแนน</Button>}
          {bill.status === "paid" && taxInvoices && (
            <Button size="sm" variant="secondary" disabled={busy} onClick={onTaxInvoice}>
              {bill.taxInvoice ? `พิมพ์ใบกำกับภาษี ${bill.taxInvoice.number}` : "ใบกำกับภาษี"}
            </Button>
          )}
          {bill.status === "paid" && onVoid && !bill.taxInvoice && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={onVoid}>ยกเลิกบิล</Button>
          )}
        </div>
      )}
    </Card>
  );
}

function Row({ label, value, muted }: { label: string; value: number; muted?: boolean }) {
  return (
    <div className={cn("flex justify-between", muted ? "text-stone-400" : "text-stone-600")}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{thb(value)}</dd>
    </div>
  );
}
