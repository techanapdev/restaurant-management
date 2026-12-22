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
    <ul className="grid grid-cols-2 gap-3 @xl:grid-cols-3 @4xl:grid-cols-4">
      {items.map((item) => (
        <li key={item.menuItemId}>
          <button
            type="button"
            onClick={() => onAdd(item)}
            className="flex h-24 w-full items-stretch gap-3 overflow-hidden rounded-xl bg-white text-left ring-1 ring-stone-200 transition hover:ring-amber-500 active:scale-[0.98]"
          >
            {item.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- resized WebP from Storage (or the shop's own link)
              <img src={item.imageUrl} alt="" loading="lazy" decoding="async" className="h-full w-24 shrink-0 object-cover" />
            )}
            <span className="flex min-w-0 flex-1 flex-col justify-between py-3 pr-3 first:pl-3">
              <span className="line-clamp-2 font-medium">{item.name}</span>
              <span className="text-sm tabular-nums text-stone-600">{thb(toBaht(priceFor(menuItemPrices(item), channel)))}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
