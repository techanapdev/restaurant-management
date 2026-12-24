import { priceFor, saleTimesText, toBaht, type OrderChannel } from "@rm/restaurant";
import { cn } from "@/lib/cn";
import { thb } from "@/lib/format";
import { menuItemPrices } from "../lib/menu-prices";
import { EmptyState } from "@/components/ui";
import type { PosMenu } from "../schema";

type Item = PosMenu["items"][number];

export interface MenuGridProps {
  items: Item[];
  /** Shown in their place but greyed out, so staff can tell the customer. */
  soldOut: ReadonlySet<string>;
  /** Last, with their hours on them; staff can still sell them. */
  offHours: ReadonlySet<string>;
  onAdd: (item: Item) => void;
  /** Prices shown are for this channel (takeaway / delivery may differ). */
  channel: OrderChannel;
}

export function MenuGrid({ items, soldOut, offHours, onAdd, channel }: MenuGridProps) {
  if (items.length === 0) return <EmptyState title="ไม่มีเมนูในหมวดนี้" />;
  return (
    <ul className="grid grid-cols-2 gap-2 @lg:grid-cols-3 @3xl:grid-cols-4 @5xl:grid-cols-5">
      {items.map((item) => (
        <li key={item.menuItemId}>
          <button
            type="button"
            disabled={soldOut.has(item.menuItemId)}
            onClick={() => onAdd(item)}
            className="flex h-22 w-full items-stretch overflow-hidden rounded-xl border border-stone-300 bg-white text-left hover:border-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 active:border-brand-700 active:bg-brand-50 disabled:pointer-events-none disabled:border-stone-200 disabled:bg-stone-100 pointer-coarse:h-26"
          >
            {item.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- resized WebP from Storage (or the shop's own link)
              <img src={item.imageUrl} alt="" loading="lazy" decoding="async" className={cn("h-full w-24 shrink-0 bg-stone-100 object-cover", soldOut.has(item.menuItemId) && "opacity-50 grayscale")} />
            )}
            <span className="flex min-w-0 flex-1 flex-col justify-between p-3">
              <span className={cn("line-clamp-2 font-medium leading-snug", offHours.has(item.menuItemId) ? "text-stone-600" : "text-stone-900")}>{item.name}</span>
              {soldOut.has(item.menuItemId)
                ? <span className="font-medium text-red-700">หมด</span>
                : (
                  <span className="flex flex-wrap items-baseline justify-between gap-x-2 tabular-nums text-stone-700">
                    {thb(toBaht(priceFor(menuItemPrices(item), channel)))}
                    {offHours.has(item.menuItemId) && <span className="truncate text-xs text-amber-800">ขาย {saleTimesText(item.saleTimes ?? [])}</span>}
                  </span>
                )}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
