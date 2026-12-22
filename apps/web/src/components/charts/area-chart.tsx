"use client";
import { useState } from "react";
import { Tooltip, TableView, type Datum } from "./chart-parts";
import { CHART, axisFormatter, formatUnit, labelEvery, niceTicks, type ChartUnit } from "./scale";
import { useWidth } from "./use-width";

const PAD = { top: 16, right: 16, bottom: 28, left: 48 };

/**
 * One series over time (sales per day). Hover or arrow keys move a crosshair that snaps to
 * the nearest day; the readout shows that day's value.
 */
export function AreaChart({ data, unit = "thb", label, valueLabel = "ยอดขาย", height = 240 }: {
  data: Datum[];
  unit?: ChartUnit;
  /** Accessible name: what the chart shows. */
  label: string;
  valueLabel?: string;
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
  const x = (i: number) => PAD.left + (data.length <= 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - (v / top) * innerH;
  const pts = data.map((d, i) => [x(i), y(d.value)] as const);
  const line = pts.map(([px, py], i) => `${i ? "L" : "M"}${px},${py}`).join("");
  const area = pts.length ? `${line}L${pts.at(-1)![0]},${y(0)}L${pts[0]![0]},${y(0)}Z` : "";
  const shown = labelEvery(data.length, innerW);
  const last = data.length - 1;

  const nearest = (clientX: number, rect: DOMRect) => {
    const rel = clientX - rect.left - PAD.left;
    return Math.min(last, Math.max(0, Math.round((rel / Math.max(1, innerW)) * last)));
  };

  return (
    <div>
      <div ref={ref} className="relative" style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={label}
            tabIndex={0}
            className="overflow-visible rounded-md outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
            onPointerMove={(e) => setActive(nearest(e.clientX, e.currentTarget.getBoundingClientRect()))}
            onPointerLeave={() => setActive(null)}
            onFocus={() => setActive(last)}
            onBlur={() => setActive(null)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? last) - 1));
              if (e.key === "ArrowRight") setActive((a) => Math.min(last, (a ?? last) + 1));
            }}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? CHART.axis : CHART.grid} strokeWidth={1} />
                <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={CHART.ink2} className="tabular-nums">{yFmt(t)}</text>
              </g>
            ))}
            {data.map((d, i) => shown.has(i) && (
              <text key={d.title} x={x(i)} y={height - 8} textAnchor={i === last ? "end" : i === 0 ? "start" : "middle"} fontSize={11} fill={CHART.ink2}>{d.label}</text>
            ))}
            <path d={area} fill={CHART.accentWash} fillOpacity={0.1} />
            <path d={line} fill="none" stroke={CHART.accent} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {active !== null && pts[active] && (
              <line x1={pts[active][0]} x2={pts[active][0]} y1={PAD.top} y2={y(0)} stroke={CHART.axis} strokeWidth={1} />
            )}
            {pts.length > 0 && (() => {
              const i = active ?? last;
              const [px, py] = pts[i]!;
              return <circle cx={px} cy={py} r={4.5} fill={CHART.accent} stroke="white" strokeWidth={2} />;
            })()}
          </svg>
        )}
        {active !== null && pts[active] && data[active] && (
          <Tooltip x={pts[active][0]} y={pts[active][1]} width={width} title={data[active].title} value={format(data[active].value)} />
        )}
      </div>
      <TableView data={data} valueLabel={valueLabel} format={format} />
    </div>
  );
}
