import { MAX_QR_LINE_QTY, lineLabel, toBaht, type Cart, type CartAction } from "@rm/restaurant";
import { Button, Dialog, Stepper } from "@/components/ui";
import { thb } from "@/lib/format";

export interface CartSheetProps {
  open: boolean;
  cart: Cart;
  /** Satang, before service charge / VAT. */
  subtotal: number;
  submitting: boolean;
  error: string | null;
  onAction: (action: CartAction) => void;
  onSubmit: () => void;
  onClose: () => void;
}

export function CartSheet({ open, cart, subtotal, submitting, error, onAction, onSubmit, onClose }: CartSheetProps) {
  return (
    <Dialog open={open} title="รายการที่เลือก" onClose={onClose}>
      {cart.lines.length === 0 ? (
        <p className="py-8 text-center text-stone-500">ยังไม่ได้เลือกเมนู</p>
      ) : (
        <div className="space-y-4">
          <ul className="max-h-[50vh] space-y-3 overflow-y-auto">
            {cart.lines.map((line) => (
              <li key={line.id} className="space-y-2 rounded-lg p-3 ring-1 ring-stone-200">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{lineLabel(line)}</span>
                  <span className="tabular-nums">{line.unitPrice === 0 ? "บุฟเฟต์" : thb(toBaht(line.unitPrice * line.qty))}</span>
                </div>
                <div className="flex items-center gap-3">
                  <Stepper
                    label={lineLabel(line)}
                    value={line.qty}
                    max={MAX_QR_LINE_QTY}
                    onChange={(qty) => onAction({ type: "setQty", lineId: line.id, qty })}
                  />
                  <input
                    aria-label={`หมายเหตุ ${lineLabel(line)}`}
                    placeholder="หมายเหตุ เช่น ไม่เผ็ด"
                    maxLength={200}
                    value={line.note}
                    onChange={(e) => onAction({ type: "setNote", lineId: line.id, note: e.target.value })}
                    className="h-9 min-w-0 flex-1 rounded-md border border-stone-200 px-2 text-sm"
                  />
                </div>
              </li>
            ))}
          </ul>
          <div className="flex justify-between text-lg font-semibold">
            <span>รวม</span>
            <span className="tabular-nums">{thb(toBaht(subtotal))}</span>
          </div>
          <p className="text-xs text-stone-500">ราคาอาจมีค่าบริการ/VAT เพิ่มตอนเช็กบิล ชำระเงินกับพนักงาน</p>
          {error && <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
          <Button size="lg" className="w-full bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]" disabled={submitting} onClick={onSubmit}>
            {submitting ? "กำลังส่ง…" : "ยืนยันสั่งอาหาร"}
          </Button>
        </div>
      )}
    </Dialog>
  );
}
