import Link from "next/link";
import { thb } from "@/lib/format";
import type { FloorSession } from "../schema";

/** Open parties without a table (takeaway / delivery at the counter), linking to checkout. */
export function CounterStrip({ sessions, checkoutHref }: { sessions: FloorSession[]; checkoutHref: (s: FloorSession) => string }) {
  if (sessions.length === 0) return null;
  return (
    <section aria-label="หน้าร้าน / กลับบ้าน" className="shrink-0">
      <h2 className="mb-2 text-sm font-medium text-stone-500">หน้าร้าน · รอชำระ</h2>
      <ul className="flex gap-2 overflow-x-auto pb-1">
        {sessions.map((s) => (
          <li key={s.id} className="shrink-0">
            <Link href={checkoutHref(s)} className="flex flex-col rounded-lg border border-stone-200 bg-white px-4 py-2 hover:border-brand-600">
              <span className="font-medium">{s.label}</span>
              <span className="text-sm tabular-nums text-stone-600">{s.itemCount} รายการ · {thb(s.amount)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
