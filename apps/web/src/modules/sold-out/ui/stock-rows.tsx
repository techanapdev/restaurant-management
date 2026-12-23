import type { StockState } from "@rm/restaurant";
import { Badge, Button } from "@/components/ui";
import type { StockItem } from "../schema";

export interface StockRowsProps {
  items: StockItem[];
  /** The item being saved; every button waits for it. */
  changing: string | null;
  onSet: (menuItemId: string, state: StockState) => void;
}

const BACK: Record<Exclude<StockState, "available">, string> = {
  today: "กลับมาขายเองพรุ่งนี้",
  until_back: "จนกว่าจะกดขายต่อ",
};

export function StockRows({ items, changing, onSet }: StockRowsProps) {
  return (
    <ul className="divide-y divide-stone-200" aria-busy={changing !== null}>
      {items.map((i) => (
        <li key={i.menuItemId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
          <div className="min-w-40 flex-1">
            <p className="font-medium leading-snug text-stone-900">{i.name}</p>
            {i.state !== "available" && (
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-stone-600"><Badge tone="danger">หมด</Badge>{BACK[i.state]}</p>
            )}
          </div>
          <div className="flex gap-2">
            {i.state === "available" ? (
              <>
                <RowButton item={i} label="หมดวันนี้" changing={changing} onClick={() => onSet(i.menuItemId, "today")} />
                <RowButton item={i} label="หมดไม่มีกำหนด" changing={changing} onClick={() => onSet(i.menuItemId, "until_back")} />
              </>
            ) : (
              <RowButton item={i} label="ขายต่อ" changing={changing} onClick={() => onSet(i.menuItemId, "available")} />
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function RowButton({ item, label, changing, onClick }: { item: StockItem; label: string; changing: string | null; onClick: () => void }) {
  return (
    <Button size="sm" variant="secondary" aria-label={`${item.name}: ${label}`} disabled={changing !== null} onClick={onClick}>
      {label}
    </Button>
  );
}
