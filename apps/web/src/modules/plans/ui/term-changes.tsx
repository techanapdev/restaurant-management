import { termChanges } from "@rm/platform/billing";
import { num } from "@/lib/format";
import { bahtText, cycleOf } from "../format";
import type { ShopTerms } from "../schema";

/** What changes at the next payment; nothing when the terms stay the same. */
export function TermChanges({ terms }: { terms: ShopTerms }) {
  const changes = termChanges(terms.now, terms.next, terms.cycle);
  if (changes.length === 0) return null;
  const money = (n: number | null, perBranch: boolean) => (n === null ? "ยังไม่มีราคา" : `${bahtText(n)}${perBranch ? " ต่อสาขา" : ""}`);
  return (
    <div className="rounded-lg bg-amber-50 p-4 text-sm text-stone-800">
      <p className="font-medium text-stone-900">ตั้งแต่รอบชำระถัดไป</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {changes.map((c) => (
          <li key={c.kind === "feature" ? c.label : c.kind}>
            {c.kind === "price" ? `ราคา${cycleOf(terms.cycle).label} ${money(c.from, c.fromPerBranch)} เป็น ${money(c.to, c.toPerBranch)}`
              : c.kind === "branches" ? `จำนวนสาขาสูงสุด ${num(c.from)} เป็น ${num(c.to)}`
              : `${c.on ? "เพิ่ม" : "ไม่รวม"}${c.label}`}
          </li>
        ))}
      </ul>
    </div>
  );
}
