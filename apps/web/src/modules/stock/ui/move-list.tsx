"use client";
import { useCallback, useEffect, useState } from "react";
import { EmptyState, ErrorNotice, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { date, thb, time } from "@/lib/format";
import { getHistory } from "../api-client";
import type { StockItem, StockMove } from "../schema";
import { amount } from "./amount";

const KIND: Record<StockMove["kind"], string> = { receive: "รับของ", waste: "ของเสีย", count: "นับของ", sale: "ขาย", sale_cancel: "ยกเลิกรายการ" };

/** What came in and went out of one ingredient at a branch, latest first. */
export function MoveList({ branchId, item }: { branchId: string; item: StockItem }) {
  const [moves, setMoves] = useState<StockMove[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => getHistory(branchId, item.id).then(
    (m) => { setMoves(m); setError(null); },
    (err: unknown) => setError(err instanceof Error ? err.message : "โหลดประวัติไม่สำเร็จ"),
  ), [branchId, item.id]);
  useEffect(() => { void load(); }, [load]);

  if (error) return <ErrorNotice message={error} onRetry={() => void load()} />;
  if (!moves) return <Skeleton className="h-64" />;
  if (moves.length === 0) return <EmptyState icon="clock" title="ยังไม่มีรายการ" />;
  return (
    <ul className="divide-y divide-stone-100">
      {moves.map((m) => (
        <li key={m.id} className="flex items-start justify-between gap-4 py-2.5 text-sm">
          <div className="min-w-0">
            <p className="font-medium text-stone-900">{KIND[m.kind]}{m.dish && ` · ${m.dish}`}</p>
            <p className="text-stone-600">
              {date(m.at)} {time(m.at)}{m.by && ` · ${m.by}`}{m.cost !== null && ` · ${thb(m.cost)}`}{m.note && ` · ${m.note}`}
            </p>
          </div>
          <div className="shrink-0 text-right tabular-nums">
            <p className={cn("font-medium", m.change < 0 ? "text-stone-900" : "text-emerald-700")}>{m.change > 0 && "+"}{amount(m.change)}</p>
            <p className="text-stone-500">เหลือ {amount(m.onHand)}</p>
          </div>
        </li>
      ))}
      {moves.length === 100 && <li className="py-3 text-center text-sm text-stone-500">แสดง 100 รายการล่าสุด</li>}
    </ul>
  );
}
