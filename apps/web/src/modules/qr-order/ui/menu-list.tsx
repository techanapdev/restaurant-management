import { EmptyState, Icon } from "@/components/ui";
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
    <ul className="space-y-2.5">
      {items.map((item) => {
        const qty = inCart.get(item.menuItemId) ?? 0;
        return (
          <li key={item.menuItemId} className="flex gap-3 rounded-[var(--brand-radius)] bg-white/80 p-3 ring-1 ring-black/5">
            {item.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- shop-provided image URLs, any host
              <img src={item.imageUrl} alt="" loading="lazy" className="size-24 shrink-0 rounded-[calc(var(--brand-radius)*0.75)] bg-black/5 object-cover" />
            )}
            <div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
              <div>
                <div className="font-medium leading-snug">{item.name}</div>
                {item.description && <p className="line-clamp-2 text-sm opacity-70">{item.description}</p>}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold tabular-nums">
                  {included.has(item.menuItemId) ? <span className="text-sm font-medium text-emerald-700">รวมในบุฟเฟต์</span> : thb(item.price)}
                </span>
                {canOrder && (
                  <button
                    type="button"
                    onClick={() => onAdd(item)}
                    aria-label={`เพิ่ม ${item.name}`}
                    className="relative grid size-11 place-items-center rounded-full bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] shadow-card transition-transform active:scale-95"
                  >
                    <Icon name="plus" size={20} />
                    {qty > 0 && (
                      <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-[var(--brand-fg)] px-1 text-center text-xs font-semibold leading-5 text-[var(--brand-bg)] ring-2 ring-[var(--brand-bg)]">
                        {qty}
                      </span>
                    )}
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
