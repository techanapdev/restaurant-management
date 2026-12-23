import { Stat, StatRow } from "@/components/ui";
import { num, thb } from "@/lib/format";
import type { HistorySummary as Summary } from "../schema";

/** Cancelled bills and items in the range, and who did them. Counts only: no judgement. */
export function HistorySummary({ summary }: { summary: Summary }) {
  return (
    <section aria-label="สรุปการยกเลิก" className="space-y-4">
      <StatRow className="[&>:last-child]:col-span-2 lg:[&>:last-child]:col-span-1">
        <Stat label="บิลที่ยกเลิก" value={num(summary.voidedBills)} />
        <Stat label="รายการอาหารที่ยกเลิก" value={num(summary.voidedItems)} />
        <Stat label="มูลค่าที่ยกเลิกรวม" value={thb(summary.voidedAmount)} />
      </StatRow>
      {summary.perPerson.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-sm tabular-nums [&_td]:py-2.5 [&_td]:pr-4 [&_th]:py-2 [&_th]:pr-4 [&_td:not(:first-child)]:text-right [&_th:not(:first-child)]:text-right">
            <caption className="sr-only">การยกเลิกแยกตามคนทำ</caption>
            <thead className="border-b border-stone-200 text-left text-stone-600">
              <tr>{["คนทำ", "บิล", "รายการ", "มูลค่า"].map((h) => <th key={h} scope="col" className="font-medium">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {summary.perPerson.map((p) => (
                <tr key={p.userId ?? "system"}>
                  <th scope="row" className="text-left font-medium text-stone-900">{p.name ?? "ระบบ"}</th>
                  <td>{num(p.voidedBills)}</td><td>{num(p.voidedItems)}</td><td>{thb(p.voidedAmount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
