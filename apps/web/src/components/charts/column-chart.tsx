"use client";
import { useState } from "react";
import { Tooltip, TableView, type Datum } from "./chart-parts";
import { CHART, axisFormatter, formatUnit, labelEvery, niceTicks, type ChartUnit } from "./scale";
import { useWidth } from "./use-width";

const PAD = { top: 16, right: 8, bottom: 28, left: 48 };

/** Columns per category (sales per hour). `highlight` marks the current one in the accent. */
export function ColumnChart({ data, unit = "thb", label, valueLabel = "ยอดขาย", highlight, height = 220 }: {
  data: Datum[];
  unit?: ChartUnit;
  label: string;
  valueLabel?: string;
  highlight?: number;
  height?: number;
}) {
  const format = (n: number) => formatUnit(unit, n);
  const { ref, width } = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const ticks = niceTicks(Math.max(0, ...data.map((d) => d.value)));
  const yFmt = axisFormatter(ticks);
  const top = ticks.at(-1) ?? 1;
  const innerW = Math.max(0, width - PAD.left - PAD.right);
  const innerH = height - PAD.top - PAD.bottom;
  const band = innerW / Math.max(1, data.length);
  const barW = Math.max(2, Math.min(24, band - 2));
  const y = (v: number) => PAD.top + innerH - (v / top) * innerH;
  const shown = labelEvery(data.length, innerW, 36);

  // Rounded 4px at the data end, square on the baseline.
  const bar = (cx: number, v: number) => {
    const h = Math.max(0, y(0) - y(v));
    if (h === 0) return "";
    const r = Math.min(4, h, barW / 2);
    const l = cx - barW / 2, rr = cx + barW / 2, b = y(0), t = b - h;
    return `M${l},${b}V${t + r}Q${l},${t} ${l + r},${t}H${rr - r}Q${rr},${t} ${rr},${t + r}V${b}Z`;
  };

  return (
    <div>
      <div ref={ref} className="relative" style={{ height }}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={label} className="overflow-visible" onPointerLeave={() => setActive(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? CHART.axis : CHART.grid} strokeWidth={1} />
                <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={CHART.ink2} className="tabular-nums">{yFmt(t)}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const cx = PAD.left + band * i + band / 2;
              const on = active === i;
              const fill = i === highlight || on ? CHART.accent : "var(--color-brand-200)";
              return (
                <g key={d.title}>
                  <path d={bar(cx, d.value)} fill={fill} />
                  {shown.has(i) && <text x={cx} y={height - 8} textAnchor="middle" fontSize={11} fill={CHART.ink2}>{d.label}</text>}
                  <rect
                    x={PAD.left + band * i}
                    y={PAD.top}
                    width={band}
                    height={innerH}
                    fill="transparent"
                    tabIndex={0}
                    role="graphics-symbol"
                    aria-label={`${d.title}: ${format(d.value)}`}
                    className="outline-none"
                    onPointerEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                  />
                </g>
              );
            })}
          </svg>
        )}
        {active !== null && data[active] && (
          <Tooltip x={PAD.left + band * active + band / 2} y={y(data[active].value)} width={width} title={data[active].title} value={format(data[active].value)} />
        )}
      </div>
      <TableView data={data} valueLabel={valueLabel} format={format} />
    </div>
  );
}
