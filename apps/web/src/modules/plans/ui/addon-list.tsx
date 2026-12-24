import { ADDON_BUNDLE_PRICE, addonYearly, ADDONS, type PlanFeatures } from "@rm/platform/billing";
import { Badge } from "@/components/ui";
import { bahtText } from "../format";

function Price({ monthly }: { monthly: number }) {
  return (
    <span className="shrink-0 text-right tabular-nums text-stone-900">
      {bahtText(monthly)} / เดือน
      <span className="block text-sm font-normal text-stone-600">หรือ {bahtText(addonYearly(monthly))} / ปี</span>
    </span>
  );
}

/** Add-on prices per branch, by the month or the year; `has` marks the ones a shop already uses. */
export function AddonList({ has }: { has?: PlanFeatures }) {
  return (
    <ul className="divide-y divide-stone-200">
      {ADDONS.map((a) => (
        <li key={a.key} className="flex items-center justify-between gap-4 py-3">
          <span className="text-stone-900">{a.label}{has?.[a.key] && <Badge tone="success" className="ml-2">ใช้อยู่</Badge>}</span>
          <span className="font-medium"><Price monthly={a.price} /></span>
        </li>
      ))}
      <li className="flex items-center justify-between gap-4 py-3 font-semibold text-stone-900">
        <span>ครบชุดทั้ง {ADDONS.length} อย่าง</span>
        <Price monthly={ADDON_BUNDLE_PRICE} />
      </li>
    </ul>
  );
}
