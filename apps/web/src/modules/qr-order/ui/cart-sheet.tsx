import { toBaht, type Cart, type CartAction } from "@rm/restaurant";
import { CartLines } from "@/components/customer-menu/cart-lines";
import { Button, Dialog, EmptyState, ErrorNotice } from "@/components/ui";
import { thb } from "@/lib/format";
import type { SendState } from "../hooks/use-qr-cart";

export interface CartSheetProps {
  open: boolean;
  cart: Cart;
  /** Satang, before service charge / VAT. */
  subtotal: number;
  state: SendState;
  /** Stop trying to send. */
  onStop: () => void;
  error: string | null;
  /** Entering a discount code while ordering. */
  promoCode: React.ReactNode;
  onAction: (action: CartAction) => void;
  onSubmit: () => void;
  onClose: () => void;
}

export function CartSheet({ open, cart, subtotal, state, onStop, error, promoCode, onAction, onSubmit, onClose }: CartSheetProps) {
  return (
    <Dialog open={open} title="รายการที่เลือก" onClose={onClose} sheet
      footer={cart.lines.length > 0 && (
        <div className="w-full space-y-3">
          <div className="flex items-baseline justify-between text-lg font-semibold">
            <span>รวม</span>
            <span className="tabular-nums">{thb(toBaht(subtotal))}</span>
          </div>
          {state === "retrying" && (
            <div role="status" className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <span>สัญญาณหลุด กำลังส่งซ้ำให้เอง เปิดหน้านี้ค้างไว้</span>
              <Button size="sm" variant="secondary" onClick={onStop}>หยุดส่ง</Button>
            </div>
          )}
          <Button size="lg" variant="themed" className="w-full" loading={state !== "idle"} onClick={onSubmit}>
            {state === "retrying" ? "รอสัญญาณ…" : state === "sending" ? "กำลังส่ง…" : "ยืนยันสั่งอาหาร"}
          </Button>
        </div>
      )}>
      {cart.lines.length === 0 ? (
        <EmptyState icon="receipt" title="ยังไม่ได้เลือกเมนู">แตะ + ที่เมนูเพื่อเพิ่มรายการ</EmptyState>
      ) : (
        <div className="space-y-4">
          <CartLines cart={cart} onAction={onAction} freeLabel="บุฟเฟต์" />
          {promoCode}
          <p className="text-xs text-stone-500">ราคาอาจมีค่าบริการ/VAT เพิ่มตอนเช็กบิล ชำระเงินกับพนักงาน</p>
          {error && <ErrorNotice message={error} />}
        </div>
      )}
    </Dialog>
  );
}
