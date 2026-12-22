import type { TopItem } from "../server/queries";
import { num } from "@/lib/format";

export function TopItems({ items }: { items: TopItem[] }) {
  if (items.length === 0) return <p className="text-sm text-stone-500">ยังไม่มีออร์เดอร์</p>;
  const max = Math.max(...items.map((i) => i.qty));
  return (
    <ol className="space-y-2">
      {items.map((i) => (
        <li key={i.name} className="grid grid-cols-[1fr_auto] items-center gap-x-3 text-sm">
          <span>{i.name}</span>
          <span className="tabular-nums text-stone-600">{num(i.qty)}</span>
          <span className="col-span-2 h-1.5 rounded bg-stone-100">
            <span className="block h-full rounded bg-amber-600" style={{ width: `${(i.qty / max) * 100}%` }} />
          </span>
        </li>
      ))}
    </ol>
  );
}
