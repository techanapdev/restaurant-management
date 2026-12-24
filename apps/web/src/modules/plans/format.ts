import { ADDON_BUNDLE_PRICE, addonYearly, ADDONS, type PlanTerms } from "@rm/platform/billing";
import { num } from "@/lib/format";

export const CYCLES = [{ key: "monthly", per: "เดือน", label: "รายเดือน" }, { key: "yearly", per: "ปี", label: "รายปี" }] as const;
export const cycleOf = (key: "monthly" | "yearly") => CYCLES[key === "yearly" ? 1 : 0];

export const bahtText = (n: number) => `฿${num(n)}`;
export const branchText = (n: number) => (n === 1 ? "1 สาขา" : `สูงสุด ${num(n)} สาขา`);
/** The cycles a plan is sold on, with their prices, monthly first. */
export const offers = (t: Pick<PlanTerms, "monthly" | "yearly">) =>
  CYCLES.flatMap((c) => { const amount = t[c.key]; return amount === null ? [] : [{ ...c, amount }]; });
/** "฿590 / เดือน · ฿5,900 / ปี" */
export const priceText = (t: Pick<PlanTerms, "monthly" | "yearly">) =>
  offers(t).map((o) => `${bahtText(o.amount)} / ${o.per}`).join(" · ") || "ยังไม่ตั้งราคา";

/** Every add-on price in one line, for the team's forms: "สต็อก… ฿390 / ฿3,900 · …". */
export const addonPriceLine = [...ADDONS.map((a) => ({ label: a.label, price: a.price })), { label: "ครบชุด", price: ADDON_BUNDLE_PRICE }]
  .map((a) => `${a.label} ${bahtText(a.price)} / ${bahtText(addonYearly(a.price))}`).join(" · ");
