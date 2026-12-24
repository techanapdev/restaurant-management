import { describeHistory, historyPlace, type HistoryRow } from "@rm/restaurant";
import { Icon } from "@/components/ui/icon";
import { date, thb } from "@/lib/format";

const clock = (iso: string) => new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

/** One change: what, how much, when, who and where; opens to the values before and after. */
export function HistoryEntry({ row }: { row: HistoryRow }) {
  const { title, changes } = describeHistory(row);
  const who = `${row.actorName ?? "ระบบ"}${row.viaAi ? ` ผ่าน ${row.viaAi}` : ""}${row.setupTeam ? " (ทีมเซตอัป)" : ""}`;
  const where = [row.branchName ?? "ทุกสาขา", historyPlace(row)].filter(Boolean).join(" · ");
  const head = (
    <div className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 sm:grid-cols-[minmax(0,1fr)_auto]">
      <p className="break-words font-medium text-stone-900">{title}</p>
      {row.amount !== null && <p className="tabular-nums font-medium text-stone-900 sm:text-right">{thb(row.amount)}</p>}
      <p className="text-sm text-stone-600 sm:col-span-2">
        <time dateTime={row.at}>{date(row.at)} {clock(row.at)}</time> · {who} · {where}
      </p>
      {row.reason && <p className="break-words text-sm text-stone-700 sm:col-span-2">เหตุผล: {row.reason}</p>}
    </div>
  );
  if (changes.length === 0) return <li className="flex py-3 pl-7">{head}</li>;
  return (
    <li>
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none gap-2.5 py-3 hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden">
          <Icon name="chevron-right" className="mt-1 text-stone-500 group-open:rotate-90" />
          {head}
        </summary>
        <div className="overflow-x-auto pb-4 pl-7">
          <table className="w-full max-w-2xl text-sm [&_td]:py-2 [&_td]:pr-4 [&_th]:py-2 [&_th]:pr-4">
            <caption className="sr-only">ค่าก่อนและหลังแก้</caption>
            <thead className="border-b border-stone-200 text-left text-stone-600">
              <tr>{["ข้อมูล", "ก่อน", "หลัง"].map((h) => <th key={h} scope="col" className="font-medium">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-stone-100 align-top tabular-nums">
              {changes.map((c) => (
                <tr key={c.key}>
                  <th scope="row" className="text-left font-normal text-stone-600">{c.label}</th>
                  <td className="break-words text-stone-600">{c.before ?? "-"}</td>
                  <td className="break-words text-stone-900">{c.after ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </li>
  );
}
