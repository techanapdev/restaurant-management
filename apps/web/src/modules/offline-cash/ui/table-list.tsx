import { formatTHB, OFFLINE_BLOCK_TEXT, type OfflineBlock, type OfflineTable } from "@rm/restaurant";
import { cn } from "@/lib/cn";

export interface TableRow { table: OfflineTable; block: OfflineBlock | null; total: number }

/** Open tables with what they owe, or why they can't be billed offline. */
export function TableList({ rows, selectedId, onSelect }: { rows: TableRow[]; selectedId: string | null; onSelect: (id: string) => void }) {
  return (
    <ul className="divide-y divide-stone-200 border-y border-stone-200">
      {rows.map(({ table, block, total }) => (
        <li key={table.id}>
          <button type="button" disabled={block !== null} aria-pressed={table.id === selectedId} onClick={() => onSelect(table.id)}
            className={cn(
              "flex min-h-14 w-full items-center justify-between gap-3 px-3 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600",
              table.id === selectedId ? "bg-brand-50" : "enabled:hover:bg-stone-50",
            )}>
            <span className="min-w-0">
              <span className={cn("block font-medium", block && "text-stone-600")}>{table.atTable ? `โต๊ะ ${table.label}` : table.label}</span>
              {block && <span className="block text-sm text-stone-600">{OFFLINE_BLOCK_TEXT[block]}</span>}
            </span>
            {!block && <span className="shrink-0 font-semibold tabular-nums">{formatTHB(total)}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
