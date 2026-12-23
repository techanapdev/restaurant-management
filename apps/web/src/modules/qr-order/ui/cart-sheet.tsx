import { MAX_QR_LINE_QTY, lineLabel, toBaht, type Cart, type CartAction } from "@rm/restaurant";
import { Button, Dialog, EmptyState, ErrorNotice, Stepper } from "@/components/ui";
import { thb } from "@/lib/format";

export interface CartSheetProps {
  open: boolean;
  cart: Cart;
  /** Satang, before service charge / VAT. */
  subtotal: number;
  submitting: boolean;
  error: string | null;
  /** Entering a discount code while ordering. */
  promoCode: React.ReactNode;
  onAction: (action: CartAction) => void;
  onSubmit: () => void;
  onClose: () => void;
}

export function CartSheet({ open, cart, subtotal, submitting, error, promoCode, onAction, onSubmit, onClose }: CartSheetProps) {
  return (
    <Dialog open={open} title="รายการที่เลือก" onClose={onClose} sheet
      footer={cart.lines.length > 0 && (
        <div className="w-full space-y-3">
          <div className="flex items-baseline justify-between text-lg font-semibold">
            <span>รวม</span>
            <span className="tabular-nums">{thb(toBaht(subtotal))}</span>
          </div>
          <Button size="lg" className="w-full bg-[var(--brand-primary)]! text-[var(--brand-primary-fg)]! hover:opacity-90" loading={submitting} onClick={onSubmit}>
            {submitting ? "กำลังส่ง…" : "ยืนยันสั่งอาหาร"}
          </Button>
        </div>
      )}>
      {cart.lines.length === 0 ? (
        <EmptyState icon="receipt" title="ยังไม่ได้เลือกเมนู">แตะ + ที่เมนูเพื่อเพิ่มรายการ</EmptyState>
      ) : (
        <div className="space-y-4">
          <ul className="divide-y divide-stone-100">
            {cart.lines.map((line) => (
              <li key={line.id} className="space-y-2 py-3 first:pt-0">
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
                    className="h-10 min-w-0 flex-1 rounded-lg border px-3 text-sm"
                  />
                </div>
              </li>
            ))}
          </ul>
          {promoCode}
          <p className="text-xs text-stone-500">ราคาอาจมีค่าบริการ/VAT เพิ่มตอนเช็กบิล ชำระเงินกับพนักงาน</p>
          {error && <ErrorNotice message={error} />}
        </div>
      )}
    </Dialog>
  );
}
