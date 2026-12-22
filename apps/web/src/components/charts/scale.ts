/** Shared chart maths and tokens. Pure functions; no DOM. */

export const CHART = {
  accent: "var(--color-brand-600)",
  accentWash: "var(--color-brand-500)",
  muted: "var(--color-stone-300)",
  grid: "#ebe8e4",
  axis: "#c9c4bd",
  ink2: "#6b645d",
} as const;

/** Categorical order for identities (payment methods). Validated: adjacent CVD ΔE ≥ 11.8. */
export const CATEGORICAL = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac"] as const;

/** Round max up to a clean axis top and give `count` evenly spaced ticks from 0. */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}

/** Axis label: full under 10,000, compact above (12K, 1.2M), one style per axis. */
export function axisFormatter(ticks: number[]): (n: number) => string {
  const top = ticks.at(-1) ?? 0;
  if (top < 10_000) return (n) => new Intl.NumberFormat("en-US").format(n);
  const f = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
  return (n) => f.format(n);
}

/** Indices to label on a category axis so labels never crowd (always keeps the last). */
export function labelEvery(count: number, width: number, minGap = 56): Set<number> {
  const fit = Math.max(1, Math.floor(width / minGap));
  const step = Math.max(1, Math.ceil(count / fit));
  const keep = new Set<number>();
  for (let i = count - 1; i >= 0; i -= step) keep.add(i);
  return keep;
}

/** How a chart prints its values. A name, not a function, so Server Components can pass it. */
export type ChartUnit = "thb" | "number";
const THB = new Intl.NumberFormat("th-TH", { style: "currency", currency: "THB", maximumFractionDigits: 0 });
const NUM = new Intl.NumberFormat("th-TH");
export const formatUnit = (unit: ChartUnit, n: number) => (unit === "thb" ? THB.format(n) : NUM.format(n));
