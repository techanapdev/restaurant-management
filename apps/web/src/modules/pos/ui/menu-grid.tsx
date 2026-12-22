import { thb } from "@/lib/format";
import { EmptyState } from "@/components/ui";
import type { PosMenu } from "../schema";

type Item = PosMenu["items"][number];

export interface MenuGridProps {
  items: Item[];
  onAdd: (item: Item) => void;
}

export function MenuGrid({ items, onAdd }: MenuGridProps) {
  if (items.length === 0) return <EmptyState title="ไม่มีเมนูในหมวดนี้" />;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
      {items.map((item) => (
        <li key={item.menuItemId}>
          <button
            type="button"
            onClick={() => onAdd(item)}
            className="flex h-24 w-full flex-col justify-between rounded-xl bg-white p-3 text-left ring-1 ring-stone-200 transition hover:ring-amber-500 active:scale-[0.98]"
          >
            <span className="line-clamp-2 font-medium">{item.name}</span>
            <span className="text-sm tabular-nums text-stone-600">{thb(item.price)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
