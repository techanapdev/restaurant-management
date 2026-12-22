import { Badge } from "@/components/ui";
import { thb } from "@/lib/format";
import type { BuffetPackage } from "../schema";

/** Prices and rules of a package in one or two lines. */
export function PackageSummary({ pkg }: { pkg: BuffetPackage }) {
  const r = pkg.rules;
  const parts = [
    r.maxItemsPerRound && r.roundMinutes ? `QR รอบละ ${r.maxItemsPerRound} จาน / ${r.roundMinutes} นาที` : null,
    r.leftoverFeePer100g ? `อาหารเหลือ ${thb(r.leftoverFeePer100g)}/100 ก.` : null,
    r.overtimeFeePer15Min ? `เกินเวลา ${thb(r.overtimeFeePer15Min)}/15 นาที` : null,
    pkg.durationMinutes ? `${pkg.durationMinutes} นาที` : null,
  ].filter(Boolean);
  return (
    <div className="space-y-1 text-sm text-stone-600">
      <p className="tabular-nums">
        {!pkg.active && <Badge tone="neutral">ปิดขาย</Badge>} จ-ศ {thb(pkg.priceAdult)}
        {pkg.priceChild !== null && ` · เด็ก ${thb(pkg.priceChild)}`}
        {(pkg.weekendPriceAdult !== null || pkg.weekendPriceChild !== null) &&
          ` · ส-อา ${thb(pkg.weekendPriceAdult ?? pkg.priceAdult)}${pkg.weekendPriceChild !== null ? ` / เด็ก ${thb(pkg.weekendPriceChild)}` : ""}`}
      </p>
      {parts.length > 0 && <p className="text-xs">{parts.join(" · ")}</p>}
    </div>
  );
}
