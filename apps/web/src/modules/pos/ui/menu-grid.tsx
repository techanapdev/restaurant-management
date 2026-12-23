import { priceFor, toBaht, type OrderChannel } from "@rm/restaurant";
import { thb } from "@/lib/format";
import { menuItemPrices } from "../lib/menu-prices";
import { EmptyState } from "@/components/ui";
import type { PosMenu } from "../schema";

type Item = PosMenu["items"][number];

export interface MenuGridProps {
  items: Item[];
  onAdd: (item: Item) => void;
  /** Prices shown are for this channel (takeaway / delivery may differ). */
  channel: OrderChannel;
}

export function MenuGrid({ items, onAdd, channel }: MenuGridProps) {
  if (items.length === 0) return <EmptyState title="ไม่มีเมนูในหมวดนี้" />;
  return (
    <ul className="grid grid-cols-2 gap-2 @lg:grid-cols-3 @3xl:grid-cols-4 @5xl:grid-cols-5">
      {items.map((item) => (
        <li key={item.menuItemId}>
          <button
            type="button"
            onClick={() => onAdd(item)}
            className="flex h-22 w-full items-stretch overflow-hidden rounded-xl border border-stone-300 bg-white text-left hover:border-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 active:border-brand-700 active:bg-brand-50 pointer-coarse:h-26"
          >
            {item.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- resized WebP from Storage (or the shop's own link)
              <img src={item.imageUrl} alt="" loading="lazy" decoding="async" className="h-full w-24 shrink-0 bg-stone-100 object-cover" />
            )}
            <span className="flex min-w-0 flex-1 flex-col justify-between p-3">
              <span className="line-clamp-2 font-medium leading-snug text-stone-900">{item.name}</span>
              <span className="tabular-nums text-stone-700">{thb(toBaht(priceFor(menuItemPrices(item), channel)))}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
