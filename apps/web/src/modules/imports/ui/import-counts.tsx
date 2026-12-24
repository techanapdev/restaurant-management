import { ENTITY_LABEL, IMPORT_ENTITIES } from "@rm/platform/imports";
import { num } from "@/lib/format";
import type { Counts, EntityCount } from "../schema";

const COLUMNS: ReadonlyArray<{ key: keyof EntityCount; before: string; after: string }> = [
  { key: "created", before: "เพิ่มใหม่", after: "เพิ่มแล้ว" },
  { key: "updated", before: "แก้ตามไฟล์", after: "แก้แล้ว" },
  { key: "unchanged", before: "เหมือนเดิม", after: "เหมือนเดิม" },
  { key: "keptEdits", before: "ร้านแก้เอง คงไว้", after: "ร้านแก้เอง คงไว้" },
  { key: "rejected", before: "ไม่นำเข้า", after: "ไม่ได้นำเข้า" },
];

/** How many of each kind go in, before (`after` false) or once done. */
export function ImportCounts({ counts, after = false }: { counts: Counts; after?: boolean }) {
  const shown = IMPORT_ENTITIES.filter((e) => counts[e]);
  // A column of zeros only takes room on a phone.
  const columns = COLUMNS.filter((c) => c.key === "created" || shown.some((e) => counts[e]![c.key] > 0));
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-stone-200 text-right text-stone-600">
            <th scope="col" className="py-2 pr-3 text-left font-medium">ข้อมูล</th>
            {columns.map((c) => <th key={c.key} scope="col" className="px-2 py-2 font-medium last:pr-0">{after ? c.after : c.before}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {shown.map((e) => (
            <tr key={e} className="text-right tabular-nums">
              <th scope="row" className="py-2.5 pr-3 text-left font-medium text-stone-900">{ENTITY_LABEL[e]}</th>
              {columns.map((c) => {
                const n = counts[e]![c.key];
                return <td key={c.key} className={n === 0 ? "px-2 text-stone-400 last:pr-0" : c.key === "rejected" ? "px-2 font-medium text-red-700 last:pr-0" : "px-2 text-stone-900 last:pr-0"}>{num(n)}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
