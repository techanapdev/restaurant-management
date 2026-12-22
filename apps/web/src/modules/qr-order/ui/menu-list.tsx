import { EmptyState } from "@/components/ui";
import { thb } from "@/lib/format";
import type { QrMenuItem } from "../schema";

export interface MenuListProps {
  items: QrMenuItem[];
  /** Menu items included in the table's buffet (shown as free). */
  included: ReadonlySet<string>;
  /** Quantity already in the cart, per menu item. */
  inCart: ReadonlyMap<string, number>;
  canOrder: boolean;
  onAdd: (item: QrMenuItem) => void;
}

export function MenuList({ items, included, inCart, canOrder, onAdd }: MenuListProps) {
  if (items.length === 0) return <EmptyState title="ไม่มีเมนูในหมวดนี้" />;
  return (
    <ul className="divide-y divide-stone-200">
      {items.map((item) => {
        const qty = inCart.get(item.menuItemId) ?? 0;
        return (
          <li key={item.menuItemId} className="flex gap-3 py-3">
            {item.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- shop-provided image URLs, any host
              <img src={item.imageUrl} alt="" loading="lazy" className="h-20 w-20 shrink-0 rounded-[var(--brand-radius)] object-cover" />
            )}
            <div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
              <div>
                <div className="font-medium">{item.name}</div>
                {item.description && <p className="line-clamp-2 text-sm opacity-70">{item.description}</p>}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="tabular-nums">
                  {included.has(item.menuItemId) ? <span className="text-sm font-medium text-emerald-700">รวมในบุฟเฟต์</span> : thb(item.price)}
                </span>
                {canOrder && (
                  <button
                    type="button"
                    onClick={() => onAdd(item)}
                    aria-label={`เพิ่ม ${item.name}`}
                    className="h-11 min-w-11 rounded-full bg-[var(--brand-primary)] px-3 text-sm font-medium text-[var(--brand-primary-fg)] active:scale-95"
                  >
                    {qty > 0 ? `+ (${qty})` : "+"}
                  </button>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
