import type { BillTotals, Cart, CartAction } from "@rm/restaurant";
import { lineLabel, toBaht } from "@rm/restaurant";
import { Button, Icon } from "@/components/ui";
import { thb } from "@/lib/format";
import { ChannelSwitch } from "./channel-switch";

export interface CartPanelProps {
  cart: Cart;
  totals: BillTotals;
  vatMode: "none" | "inclusive" | "exclusive";
  /** Ordering for a seated table: channel is fixed to dine-in. */
  tableLabel: string | null;
  submitting: boolean;
  /** Offer "send and pay" (takeaway at the counter, for staff who take payment). */
  canPayNow: boolean;
  onAction: (action: CartAction) => void;
  onSubmit: () => void;
  onSubmitAndPay: () => void;
}

export function CartPanel({ cart, totals, vatMode, tableLabel, submitting, canPayNow, onAction, onSubmit, onSubmitAndPay }: CartPanelProps) {
  const empty = cart.lines.length === 0;
  return (
    <aside aria-label="ตะกร้า" className="flex h-full max-h-[50dvh] flex-col gap-3 border-t border-stone-200 bg-white p-4 md:max-h-none md:border-l md:border-t-0">
      {tableLabel ? (
        <div className="flex items-center justify-center gap-2 rounded-lg bg-brand-50 px-3 py-2.5 font-medium text-brand-900 ring-1 ring-inset ring-brand-200">
          <Icon name="utensils" size={16} />ทานที่ร้าน · โต๊ะ {tableLabel}
        </div>
      ) : (
        <ChannelSwitch value={cart.channel} onChange={(channel) => onAction({ type: "setChannel", channel })} />
      )}

      <ul className="-mx-4 flex-1 divide-y divide-stone-100 overflow-y-auto border-y border-stone-100 px-4">
        {empty && (
          <li className="flex flex-col items-center py-14 text-center">
            <span className="mb-3 grid size-11 place-items-center rounded-full bg-stone-100 text-stone-400"><Icon name="receipt" size={20} /></span>
            <span className="text-sm font-medium text-stone-600">ยังไม่มีรายการ</span>
            <span className="text-sm text-stone-400">แตะเมนูทางซ้ายเพื่อเพิ่ม</span>
          </li>
        )}
        {cart.lines.map((line) => (
          <li key={line.id} className="py-3">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium leading-snug">{lineLabel(line)}</span>
              <span className="font-medium tabular-nums">{thb(toBaht(line.unitPrice * line.qty))}</span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className="inline-flex items-center rounded-lg bg-stone-100 p-0.5">
              <QtyButton label={`ลด ${lineLabel(line)}`} onClick={() => onAction({ type: "setQty", lineId: line.id, qty: line.qty - 1 })}>−</QtyButton>
              <span className="w-6 text-center tabular-nums" aria-label="จำนวน">{line.qty}</span>
              <QtyButton label={`เพิ่ม ${lineLabel(line)}`} onClick={() => onAction({ type: "setQty", lineId: line.id, qty: line.qty + 1 })}>+</QtyButton>
              </span>
              <input
                aria-label={`หมายเหตุ ${lineLabel(line)}`}
                placeholder="หมายเหตุ"
                maxLength={200}
                value={line.note}
                onChange={(e) => onAction({ type: "setNote", lineId: line.id, note: e.target.value })}
                className="ml-1 h-9 min-w-0 flex-1 rounded-lg border px-2.5 text-sm pointer-coarse:h-11"
              />
            </div>
          </li>
        ))}
      </ul>

      <dl className="space-y-1.5 text-sm">
        {totals.serviceCharge > 0 && <Row label="ค่าบริการ" value={totals.serviceCharge} />}
        {vatMode !== "none" && <Row label={vatMode === "inclusive" ? "VAT (รวมในราคา)" : "VAT"} value={totals.vat} />}
        <div className="flex items-baseline justify-between pt-1 text-xl font-semibold tracking-tight">
          <dt>รวม</dt>
          <dd className="tabular-nums">{thb(toBaht(totals.total))}</dd>
        </div>
      </dl>

      <div className="grid grid-cols-[auto_1fr] gap-2">
        <Button variant="secondary" size="lg" disabled={empty || submitting} onClick={() => onAction({ type: "clear" })}>
          ล้าง
        </Button>
        <Button size="lg" variant={canPayNow ? "secondary" : "primary"} disabled={empty || submitting} onClick={onSubmit}>
          {submitting ? "กำลังบันทึก…" : canPayNow ? "ส่ง (จ่ายทีหลัง)" : "ส่งออร์เดอร์"}
        </Button>
      </div>
      {canPayNow && (
        <Button size="lg" className="w-full" disabled={empty || submitting} onClick={onSubmitAndPay}>
          ส่งและชำระเงิน
        </Button>
      )}
    </aside>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between text-stone-600">
      <dt>{label}</dt>
      <dd className="tabular-nums">{thb(toBaht(value))}</dd>
    </div>
  );
}

function QtyButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick}
      className="grid size-8 place-items-center rounded-md text-lg text-stone-700 hover:bg-white hover:shadow-card pointer-coarse:size-10">
      {children}
    </button>
  );
}
