import type { BillTotals, Cart, CartAction, DeliveryApp } from "@rm/restaurant";
import { lineLabel, toBaht } from "@rm/restaurant";
import { Badge, Button } from "@/components/ui";
import { thb } from "@/lib/format";
import { ChannelSwitch } from "./channel-switch";
import { DeliveryAppPicker } from "./delivery-app-picker";

export interface CartPanelProps {
  cart: Cart;
  totals: BillTotals;
  /** Menu items that sold out after they were added. */
  soldOut: ReadonlySet<string>;
  vatMode: "none" | "inclusive" | "exclusive";
  /** Ordering for a seated table: channel is fixed to dine-in. */
  tableLabel: string | null;
  /** Apps this branch keys orders in from (none: not asked). */
  deliveryApps: DeliveryApp[];
  submitting: boolean;
  /** Offer "send and pay" (takeaway at the counter, for staff who take payment). */
  canPayNow: boolean;
  onAction: (action: CartAction) => void;
  onSubmit: () => void;
  onSubmitAndPay: () => void;
}

export function CartPanel({ cart, totals, soldOut, vatMode, tableLabel, deliveryApps, submitting, canPayNow, onAction, onSubmit, onSubmitAndPay }: CartPanelProps) {
  const empty = cart.lines.length === 0;
  return (
    <aside aria-label="ตะกร้า" className="flex h-full max-h-[50dvh] flex-col gap-3 border-t border-stone-200 bg-white p-4 md:max-h-none md:border-l md:border-t-0">
      {tableLabel ? (
        <p className="text-lg font-semibold">โต๊ะ {tableLabel} <span className="text-sm font-normal text-stone-600">ทานที่ร้าน</span></p>
      ) : (
        <>
          <ChannelSwitch value={cart.channel} onChange={(channel) => onAction({ type: "setChannel", channel })} />
          {cart.channel === "delivery" && deliveryApps.length > 0 && (
            <DeliveryAppPicker apps={deliveryApps} value={cart.delivery ?? null} onChange={(delivery) => onAction({ type: "setDelivery", delivery })} />
          )}
        </>
      )}

      <ul className="-mx-4 flex-1 divide-y divide-stone-100 overflow-y-auto border-y border-stone-100 px-4">
        {empty && (
          <li className="py-10 text-center text-sm text-stone-600">แตะเมนูเพื่อเพิ่มรายการ</li>
        )}
        {cart.lines.map((line) => (
          <li key={line.id} className="py-3">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium leading-snug">
                {lineLabel(line)}{soldOut.has(line.menuItemId) && <Badge tone="danger" className="ml-2">หมด</Badge>}
              </span>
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
        <div className="flex items-baseline justify-between pt-1 text-xl font-semibold">
          <dt>รวม</dt>
          <dd className="tabular-nums">{thb(toBaht(totals.total))}</dd>
        </div>
      </dl>

      <div className="grid grid-cols-[auto_1fr] gap-2">
        <Button variant="secondary" size="lg" disabled={empty || submitting} onClick={() => onAction({ type: "clear" })}>
          ล้าง
        </Button>
        <Button size="lg" variant={canPayNow ? "secondary" : "primary"} disabled={empty || submitting} onClick={onSubmit} data-tour="pos-send">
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
      className="grid size-8 place-items-center rounded-md text-lg text-stone-700 hover:bg-white pointer-coarse:size-10">
      {children}
    </button>
  );
}
