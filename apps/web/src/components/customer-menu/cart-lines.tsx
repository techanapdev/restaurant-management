import { MAX_QR_LINE_QTY, lineLabel, toBaht, type Cart, type CartAction } from "@rm/restaurant";
import { Stepper } from "@/components/ui";
import { thb } from "@/lib/format";

/** What a customer has chosen: change the quantity or leave a note per dish. */
export function CartLines({ cart, onAction, freeLabel }: {
  cart: Cart;
  onAction: (action: CartAction) => void;
  /** Instead of ฿0 for dishes that cost nothing (a buffet's). */
  freeLabel?: string;
}) {
  return (
    <ul className="divide-y divide-stone-100">
      {cart.lines.map((line) => (
        <li key={line.id} className="space-y-2 py-3 first:pt-0">
          <div className="flex justify-between gap-2">
            <span className="font-medium">{lineLabel(line)}</span>
            <span className="tabular-nums">{freeLabel && line.unitPrice === 0 ? freeLabel : thb(toBaht(line.unitPrice * line.qty))}</span>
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
              className="h-11 min-w-0 flex-1 rounded-lg border px-3 text-sm"
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
