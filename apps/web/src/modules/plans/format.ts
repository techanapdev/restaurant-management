import { addonYearly, ADDONS, type PlanTerms } from "@rm/platform/billing";
import { num } from "@/lib/format";

export const CYCLES = [{ key: "monthly", per: "เดือน", label: "รายเดือน" }, { key: "yearly", per: "ปี", label: "รายปี" }] as const;
export const cycleOf = (key: "monthly" | "yearly") => CYCLES[key === "yearly" ? 1 : 0];

/** Every plan and add-on price we show or charge already includes VAT. */
export const VAT_INCLUDED = "รวม VAT แล้ว";

export const bahtText = (n: number) => `฿${num(n)}`;
export const branchText = (n: number) => (n === 1 ? "1 สาขา" : `สูงสุด ${num(n)} สาขา`);
/** Who a plan is for: "5 สาขาขึ้นไป", "คิดตามจำนวนสาขา", "สูงสุด 3 สาขา". */
export const sizeText = (t: Pick<PlanTerms, "branches" | "perBranch" | "minBranches">) =>
  t.minBranches > 1 ? `${num(t.minBranches)} สาขาขึ้นไป` : t.perBranch ? "คิดตามจำนวนสาขา" : branchText(t.branches);
/** The cycles a plan is sold on, with their prices, monthly first. */
export const offers = (t: Pick<PlanTerms, "monthly" | "yearly">) =>
  CYCLES.flatMap((c) => { const amount = t[c.key]; return amount === null ? [] : [{ ...c, amount }]; });
/** "฿1,490 / เดือน · ฿14,900 / ปี", or "ต่อสาขา ฿590 / เดือน · …" */
export const priceText = (t: Pick<PlanTerms, "monthly" | "yearly" | "perBranch">) => {
  const prices = offers(t).map((o) => `${bahtText(o.amount)} / ${o.per}`).join(" · ");
  return prices ? `${t.perBranch ? "ต่อสาขา " : ""}${prices}` : "ยังไม่ตั้งราคา";
};

/** Every add-on price in one line, for the team's forms: "สต็อก… ฿390 / ฿3,900 · …". */
export const addonPriceLine = ADDONS
  .map((a) => `${a.label} ${bahtText(a.price)} / ${bahtText(addonYearly(a.price))}`).join(" · ");
