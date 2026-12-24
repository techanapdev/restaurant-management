import { EmptyState, Icon } from "@/components/ui";
import { thb } from "@/lib/format";

/** A dish as customers see it. */
export interface CustomerMenuItem {
  menuItemId: string;
  name: string;
  description: string | null;
  /** Baht. */
  price: number;
  imageUrl: string | null;
}
const NONE: ReadonlySet<string> = new Set();

export interface MenuListProps<T extends CustomerMenuItem> {
  items: T[];
  /** Shown after the others, without a button. */
  soldOut: T[];
  /** Menu items included in the table's buffet (shown as free). */
  included?: ReadonlySet<string>;
  /** Quantity already in the cart, per menu item. */
  inCart: ReadonlyMap<string, number>;
  canOrder: boolean;
  onAdd: (item: T) => void;
}

/** The dishes of a customer page, sold-out ones last. */
export function MenuList<T extends CustomerMenuItem>({ items, soldOut, included = NONE, inCart, canOrder, onAdd }: MenuListProps<T>) {
  if (items.length + soldOut.length === 0) return <EmptyState title="ไม่มีเมนูในหมวดนี้" />;
  return (
    <ul className="divide-y divide-current/10">
      {items.map((item) => {
        const qty = inCart.get(item.menuItemId) ?? 0;
        return (
          <li key={item.menuItemId} className="flex gap-3 py-4">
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
                    className="relative grid size-11 place-items-center rounded-[var(--brand-radius)] bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] active:opacity-80"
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
      {soldOut.map((item) => (
        <li key={item.menuItemId} className="flex gap-3 py-4">
          {item.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- shop-provided image URLs, any host
            <img src={item.imageUrl} alt="" loading="lazy" className="size-24 shrink-0 rounded-[calc(var(--brand-radius)*0.75)] bg-black/5 object-cover opacity-50 grayscale" />
          )}
          <div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
            <div className="font-medium leading-snug opacity-70">{item.name}</div>
            <span className="text-sm font-medium">หมด</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
