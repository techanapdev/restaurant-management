import { priceFor, toBaht, type OrderChannel } from "@rm/restaurant";
import { thb } from "@/lib/format";
import { menuItemPrices } from "../lib/menu-prices";
import { EmptyState, Icon } from "@/components/ui";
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
    <ul className="grid grid-cols-2 gap-3 @xl:grid-cols-3 @4xl:grid-cols-4">
      {items.map((item) => (
        <li key={item.menuItemId}>
          <button
            type="button"
            onClick={() => onAdd(item)}
            className="group flex h-28 w-full items-stretch overflow-hidden rounded-xl border border-stone-200 bg-white text-left shadow-card transition-[border-color,box-shadow,transform] duration-100 hover:border-brand-500 hover:shadow-pop focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 active:scale-[0.98] pointer-coarse:h-32"
          >
            {item.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- resized WebP from Storage (or the shop's own link)
              <img src={item.imageUrl} alt="" loading="lazy" decoding="async" className="h-full w-28 shrink-0 bg-stone-100 object-cover" />
            )}
            <span className="flex min-w-0 flex-1 flex-col justify-between p-3.5">
              <span className="line-clamp-2 font-medium leading-snug text-stone-900">{item.name}</span>
              <span className="flex items-center justify-between gap-2">
                <span className="font-semibold tabular-nums text-brand-800">{thb(toBaht(priceFor(menuItemPrices(item), channel)))}</span>
                <span aria-hidden className="grid size-7 place-items-center rounded-full bg-stone-100 text-stone-500 transition-colors group-hover:bg-brand-700 group-hover:text-white">
                  <Icon name="plus" size={16} />
                </span>
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
