import type { PlanElement, PlanTable } from "@rm/restaurant";
import { forwardRef } from "react";
import { cn } from "@/lib/cn";
import type { FloorAsset } from "../../schema";
import { FixtureArt } from "./fixture-art";
import { TableArt, TONES, type TableTone } from "./table-art";

export interface CanvasTable extends PlanTable {
  tone?: TableTone;
  /** Second line under the name, e.g. "4 คน". */
  caption?: string;
  /** Dishes ready to serve: a small count at the corner. */
  ready?: number;
  /** QR orders waiting for staff: a count at the other corner. */
  waiting?: number;
  selected?: boolean;
  dimmed?: boolean;
  /** Overlaps another table. */
  warn?: boolean;
}

export interface FloorPlanCanvasProps {
  width: number;
  height: number;
  elements: PlanElement[];
  tables: CanvasTable[];
  assets: FloorAsset[];
  selectedElementId?: string | null;
  /** Tables of one party, joined with a line: lists of table ids. */
  groups?: string[][];
  /** The table something is being dragged onto. */
  dropTargetId?: string | null;
  /** Editor: draw the 50 cm grid, and keep the plan in the middle of its space. */
  grid?: boolean;
  onTablePointerDown?: (id: string, e: React.PointerEvent) => void;
  onElementPointerDown?: (id: string, e: React.PointerEvent) => void;
  onTableActivate?: (id: string) => void;
  onBackgroundPointerDown?: (e: React.PointerEvent) => void;
  /** Extra SVG drawn on top (editor handles, a dragged table). */
  children?: React.ReactNode;
  className?: string;
  "aria-label": string;
}

const ACCENT = "#247247";
export const turned = (b: { x: number; y: number; rotation: number }) => `translate(${b.x} ${b.y}) rotate(${b.rotation})`;

/** Screen → plan coordinates (cm). */
export function planPoint(svg: SVGSVGElement | null, e: { clientX: number; clientY: number }) {
  const ctm = svg?.getScreenCTM();
  if (!ctm) return null;
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
  return { x: p.x, y: p.y };
}

/**
 * The shop drawn to scale (SVG, 1 unit = 1 cm). Presentational: what each table
 * looks like and what happens on a tap come from the caller (live floor or editor).
 */
export const FloorPlanCanvas = forwardRef<SVGSVGElement, FloorPlanCanvasProps>(function FloorPlanCanvas(
  { width, height, elements, tables, assets, selectedElementId, groups = [], dropTargetId, grid, onTablePointerDown, onElementPointerDown,
    onTableActivate, onBackgroundPointerDown, children, className, "aria-label": ariaLabel },
  ref,
) {
  const pad = 24;
  const assetById = new Map(assets.map((a) => [a.id, a]));
  const tableById = new Map(tables.map((t) => [t.id, t]));
  return (
    <svg
      ref={ref}
      viewBox={`${-pad} ${-pad} ${width + pad * 2} ${height + pad * 2 + 20}`}
      preserveAspectRatio={grid ? "xMidYMid meet" : "xMidYMin meet"}
      role="group"
      aria-label={ariaLabel}
      className={cn("h-full w-full touch-none select-none", className)}
    >
      <defs>
        <pattern id="plan-grid" width="50" height="50" patternUnits="userSpaceOnUse">
          <rect width="50" height="50" fill="#ffffff" />
          <circle cx="25" cy="25" r="1.8" fill="#c2c7c3" />
        </pattern>
      </defs>
      <rect x={0} y={0} width={width} height={height} rx={14} fill={grid ? "url(#plan-grid)" : "#ffffff"}
        stroke="#c2c7c3" strokeWidth={3} onPointerDown={onBackgroundPointerDown} />

      {elements.map((e) => (
        <g key={e.id} onPointerDown={onElementPointerDown && ((ev) => onElementPointerDown(e.id, ev))}
          className={onElementPointerDown ? "cursor-grab active:cursor-grabbing" : "pointer-events-none"}>
          {/* An easy target for thin things (walls, doors, TVs). */}
          {onElementPointerDown && e.kind !== "zone" && (
            <rect transform={turned(e)} x={-Math.max(e.w, 50) / 2} y={-Math.max(e.h, 50) / 2} width={Math.max(e.w, 50)} height={Math.max(e.h, 50)} fill="transparent" />
          )}
          <FixtureArt element={e} asset={e.assetId ? assetById.get(e.assetId) : undefined} />
          {e.id === selectedElementId && <Outline box={e} />}
        </g>
      ))}

      {groups.map((ids) => {
        const own = ids.flatMap((id) => tableById.get(id) ?? []).sort((a, b) => a.x + a.y - b.x - b.y);
        if (own.length < 2) return null;
        return (
          <polyline key={ids.join()} points={own.map((t) => `${t.x},${t.y}`).join(" ")} fill="none" stroke="#9cc4aa"
            strokeWidth={14} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
        );
      })}

      {tables.map((t) => (
        <Table key={t.id} table={t} target={t.id === dropTargetId} onPointerDown={onTablePointerDown} onActivate={onTableActivate} />
      ))}

      {/* Zone names on top, so fixtures and tables never hide them. */}
      {elements.filter((e) => e.kind === "zone" && e.label).map((e) => (
        <text key={`zone-${e.id}`} transform={`${turned(e)} translate(${-e.w / 2 + 18} ${e.h / 2 - 20})`} fontSize={22} fontWeight={600}
          fill="#757c77" pointerEvents="none">{e.label}</text>
      ))}

      {children}
    </svg>
  );
});

/** Selection: a thin line a little outside the item. */
function Outline({ box: b, gap = 8 }: { box: { x: number; y: number; w: number; h: number; rotation: number }; gap?: number }) {
  return (
    <rect transform={turned(b)} x={-b.w / 2 - gap} y={-b.h / 2 - gap} width={b.w + gap * 2} height={b.h + gap * 2} rx={12}
      fill="none" stroke={ACCENT} strokeWidth={4} pointerEvents="none" />
  );
}

function Table({ table: t, target, onPointerDown, onActivate }: {
  table: CanvasTable;
  target: boolean;
  onPointerDown?: (id: string, e: React.PointerEvent) => void;
  onActivate?: (id: string) => void;
}) {
  const tone = TONES[t.tone ?? "free"];
  const side = Math.min(t.w, t.h);
  const font = Math.max(20, Math.min(34, side * 0.36));
  // The caption shrinks rather than run past the table's edge.
  const small = t.caption ? Math.max(14, Math.min(22, (t.w * 1.7) / Math.max(4, t.caption.length))) : 0;
  return (
    <g
      role={onActivate ? "button" : undefined}
      tabIndex={onActivate ? 0 : undefined}
      aria-label={onActivate ? `โต๊ะ ${t.label}${t.caption ? ` ${t.caption}` : ""}${t.ready ? ` พร้อมเสิร์ฟ ${t.ready}` : ""}${t.waiting ? ` รอรับออร์เดอร์ ${t.waiting}` : ""}` : undefined}
      aria-pressed={onActivate ? !!t.selected : undefined}
      data-table={t.label}
      onPointerDown={onPointerDown ? (e) => onPointerDown(t.id, e) : undefined}
      onClick={onActivate ? () => onActivate(t.id) : undefined}
      onKeyDown={onActivate ? (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onActivate(t.id)) : undefined}
      opacity={t.dimmed ? 0.35 : 1}
      className={cn((onActivate || onPointerDown) && "cursor-pointer outline-none focus-visible:[&_.body]:stroke-brand-600")}
    >
      <g transform={turned(t)}>
        {/* The chairs' gaps are part of the target: easier to hit with a finger. */}
        <rect x={-t.w / 2 - 20} y={-t.h / 2 - 20} width={t.w + 40} height={t.h + 40} fill="transparent" />
        <TableArt table={t} tone={t.tone} warn={t.warn} />
      </g>
      {(t.selected || target) && <Outline box={t} gap={target ? 30 : 26} />}
      {/* Text stays upright whatever the table's rotation. */}
      <text x={t.x} y={t.caption ? t.y - small * 0.55 : t.y} textAnchor="middle" dominantBaseline="central"
        fontSize={font} fontWeight={600} fill={tone.text} pointerEvents="none">{t.label}</text>
      {t.caption && (
        <text x={t.x} y={t.y + font * 0.62} textAnchor="middle" dominantBaseline="central" fontSize={small}
          fill={tone.text} fillOpacity={0.8} pointerEvents="none">{t.caption}</text>
      )}
      {!!t.waiting && (
        <g pointerEvents="none">
          <circle cx={t.x - t.w / 2 + 4} cy={t.y - t.h / 2 + 2} r={18} fill="#b45309" stroke="#ffffff" strokeWidth={3} />
          <text x={t.x - t.w / 2 + 4} y={t.y - t.h / 2 + 3} textAnchor="middle" dominantBaseline="central" fontSize={20} fontWeight={600} fill="#ffffff">{t.waiting}</text>
        </g>
      )}
      {!!t.ready && (
        <g pointerEvents="none">
          <circle cx={t.x + t.w / 2 - 4} cy={t.y - t.h / 2 + 2} r={18} fill="#155c37" stroke="#ffffff" strokeWidth={3} />
          <text x={t.x + t.w / 2 - 4} y={t.y - t.h / 2 + 3} textAnchor="middle" dominantBaseline="central" fontSize={20} fontWeight={600} fill="#ffffff">{t.ready}</text>
        </g>
      )}
    </g>
  );
}
