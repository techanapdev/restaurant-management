import { ADDON_BUNDLE_PRICE, ADDONS, type PlanFeatures } from "@rm/platform/billing";
import { Badge } from "@/components/ui";
import { bahtText } from "../format";

/** Add-on prices per branch per month; `has` marks the ones a shop already uses. */
export function AddonList({ has }: { has?: PlanFeatures }) {
  return (
    <ul className="divide-y divide-stone-200">
      {ADDONS.map((a) => (
        <li key={a.key} className="flex items-center justify-between gap-4 py-3">
          <span className="text-stone-900">{a.label}{has?.[a.key] && <Badge tone="success" className="ml-2">ใช้อยู่</Badge>}</span>
          <span className="shrink-0 font-medium tabular-nums text-stone-900">{bahtText(a.price)}</span>
        </li>
      ))}
      <li className="flex items-center justify-between gap-4 py-3 font-semibold text-stone-900">
        <span>ครบชุดทั้ง {ADDONS.length} อย่าง</span>
        <span className="shrink-0 tabular-nums">{bahtText(ADDON_BUNDLE_PRICE)}</span>
      </li>
    </ul>
  );
}
