import { listedFeatures } from "@rm/platform/billing";
import { Panel } from "@/components/ui";
import { bahtText, offers, priceText, sizeText, VAT_INCLUDED } from "../format";
import type { PlanChoice } from "../schema";

/** The plans this shop can see; `pay` = it may pay for this one here. */
export function PlanChoices({ tenantId, choices, openBranches, cycle, pay }: {
  tenantId: string;
  choices: PlanChoice[];
  openBranches: number;
  cycle: "monthly" | "yearly";
  pay: (p: PlanChoice) => boolean;
}) {
  return (
    <Panel title="ราคาแต่ละแพ็กเกจ" description={`ทุกราคา${VAT_INCLUDED}`}>
      <ul className="divide-y divide-stone-100">
        {choices.map((p) => {
          const missing = listedFeatures(p.features).filter((f) => !p.features[f.key]).map((f) => f.label);
          const extra = listedFeatures(p.features).filter((f) => f.addon).map((f) => f.label);
          return (
            <li key={p.key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
              <div className="min-w-0 flex-1 basis-56">
                <p className="font-medium text-stone-900">
                  {p.name}{p.own && <span className="ml-2 text-sm font-normal text-brand-700">แพ็กเกจของร้าน</span>}
                </p>
                <p className="text-sm text-stone-600">{sizeText(p)}{extra.length > 0 && ` · รวม ${extra.join(", ")}`}{missing.length > 0 && ` · ไม่มี ${missing.join(", ")}`}</p>
                <p className="mt-0.5 text-sm tabular-nums text-stone-900">{priceText(p)}</p>
                {p.perBranch && (
                  <p className="mt-0.5 text-sm tabular-nums text-stone-600">
                    ร้านนี้จ่าย {offers(p.due).map((o) => `${bahtText(o.amount)} / ${o.per}`).join(" หรือ ")}
                    {p.minBranches > openBranches && ` (คิดขั้นต่ำ ${p.minBranches} สาขา)`}
                  </p>
                )}
              </div>
              {pay(p) && (
                <div className="flex flex-wrap gap-2">
                  {offers(p).map((o, _, all) => (
                    // A full page load: the payment page has its own Content-Security-Policy.
                    <a key={o.key} href={`/t/${tenantId}/plan/pay?plan=${p.key}&cycle=${o.key}`}
                      className={`inline-flex h-11 items-center rounded-lg px-4 text-[0.95rem] font-medium ${all.length === 1 || o.key === cycle
                        ? "bg-brand-700 text-white hover:bg-brand-800" : "border border-stone-300 bg-white text-stone-800 hover:bg-stone-50"}`}>
                      จ่าย{o.label}
                    </a>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
