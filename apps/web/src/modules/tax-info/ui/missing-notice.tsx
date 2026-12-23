import type { TaxInfo, TaxMissing } from "../schema";

const LABELS: Record<Exclude<TaxMissing, "vat">, string> = {
  legalName: "ชื่อที่จดทะเบียน", taxId: "เลขประจำตัวผู้เสียภาษี", address: "ที่อยู่สาขา", branchCode: "สำนักงานใหญ่หรือเลขที่สาขา",
};

/** Per branch, what still stops it from issuing full tax invoices (only for a registered shop). */
export function MissingNotice({ info }: { info: TaxInfo }) {
  if (!info.vatRegistered) return null;
  const waiting = info.branches.filter((b) => b.missing.length > 0);
  if (waiting.length === 0) {
    return <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800">ข้อมูลครบ ทุกสาขาออกใบกำกับภาษีเต็มรูปได้</p>;
  }
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
      <p className="font-medium">ยังออกใบกำกับภาษีเต็มรูปไม่ได้ {waiting.length} สาขา</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {waiting.map((b) => (
          <li key={b.id}>{b.name}: ขาด{b.missing.map((m) => (m === "vat" ? null : LABELS[m])).filter(Boolean).join(", ")}</li>
        ))}
      </ul>
    </div>
  );
}
