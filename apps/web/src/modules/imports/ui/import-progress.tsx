import { ENTITY_LABEL, IMPORT_ENTITIES, type ImportEntity } from "@rm/platform/imports";
import { Icon } from "@/components/ui";
import { num } from "@/lib/format";
import type { ShopImport } from "../schema";

/** Each kind of data and how far it has got. */
export function ImportProgress({ entities, membersApproved, current }: Pick<ShopImport, "entities" | "membersApproved"> & { current: ImportEntity | null }) {
  const shown = IMPORT_ENTITIES.filter((e) => (entities[e]?.rows ?? 0) > 0);
  const done = shown.filter((e) => entities[e]!.status === "applied").length;
  return (
    <div>
      <progress value={done} max={shown.length} aria-label="ความคืบหน้า" className="h-2 w-full overflow-hidden rounded-full accent-brand-700 [&::-webkit-progress-bar]:bg-stone-200 [&::-webkit-progress-value]:bg-brand-700" />
      <ul className="mt-3 divide-y divide-stone-100" aria-live="polite">
        {shown.map((e) => {
          const s = entities[e]!;
          const state = s.status === "applied" ? "เสร็จแล้ว" : e === current ? "กำลังนำเข้า…" : e === "members" && !membersApproved ? "เจ้าของยังไม่อนุมัติ" : "รอ";
          return (
            <li key={e} className="flex items-center gap-2 py-2.5 text-sm">
              {s.status === "applied" ? <Icon name="check-circle" size={18} className="text-brand-700" /> : <Icon name="clock" size={18} className="text-stone-400" />}
              <span className="font-medium text-stone-900">{ENTITY_LABEL[e]}</span>
              <span className="text-stone-600">{num(s.rows)} แถว</span>
              <span className="ml-auto text-stone-700">{state}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
