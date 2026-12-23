/** "ลด 10% (สูงสุด ฿30)" or "ลด ฿50". */
export function describeDiscount(p: { kind: "percent" | "amount"; value: number; maxDiscount?: number | null }) {
  const baht = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;
  if (p.kind === "amount") return `ลด ${baht(p.value)}`;
  return `ลด ${p.value}%${p.maxDiscount ? ` (สูงสุด ${baht(p.maxDiscount)})` : ""}`;
}
