import { CATEGORICAL } from "./scale";

/**
 * One whole split into parts (payment mix). Tall 28px blocks with a 2px gap; the share is
 * printed inside when it fits, and the legend lists every part's amount and share.
 */
export function SegmentedBar({ parts, format, label }: {
  parts: Array<{ key: string; label: string; value: number }>;
  format: (n: number) => string;
  label: string;
}) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (total <= 0) return <p className="py-6 text-center text-sm text-stone-500">ยังไม่มีการชำระเงิน</p>;
  const share = (v: number) => v / total;
  const pct = (v: number) => `${Math.round(share(v) * 100)}%`;
  return (
    <div>
      <div role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${pct(p.value)}`).join(", ")}`} className="flex h-7 gap-0.5">
        {parts.map((p, i) => p.value > 0 && (
          <div
            key={p.key}
            title={`${p.label} ${format(p.value)} (${pct(p.value)})`}
            className="flex min-w-0 items-center rounded px-2 text-xs font-semibold"
            style={{ flexGrow: p.value, flexBasis: 0, background: CATEGORICAL[i % CATEGORICAL.length], color: i === 3 ? "#0b0b0b" : "#fff" }}
          >
            {share(p.value) >= 0.12 && <span className="truncate">{pct(p.value)}</span>}
          </div>
        ))}
      </div>
      <ul className="mt-4 space-y-2 text-sm">
        {parts.map((p, i) => (
          <li key={p.key} className="flex items-center gap-2.5">
            <span aria-hidden className="size-2.5 shrink-0 rounded-sm" style={{ background: CATEGORICAL[i % CATEGORICAL.length] }} />
            <span className="flex-1 text-stone-700">{p.label}</span>
            <span className="tabular-nums text-stone-500">{pct(p.value)}</span>
            <span className="w-28 text-right font-medium tabular-nums text-stone-900">{format(p.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
