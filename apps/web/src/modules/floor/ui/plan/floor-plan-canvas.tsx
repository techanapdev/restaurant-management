import { corners, type PlanElement, type PlanTable } from "@rm/restaurant";
import { forwardRef } from "react";
import { cn } from "@/lib/cn";

/** How a table is coloured on the plan. */
export type TableTone = "free" | "occupied" | "ending" | "overdue" | "billing";

export interface CanvasTable extends PlanTable {
  tone?: TableTone;
  /** Second line under the label, e.g. "4 คน ฿284". */
  caption?: string;
  /** Small pill above the table, e.g. "พร้อมเสิร์ฟ 2". */
  badge?: string;
  selected?: boolean;
  dimmed?: boolean;
  /** Drawn with a red dashed outline (e.g. overlaps another table). */
  warn?: boolean;
}

export interface FloorPlanCanvasProps {
  width: number;
  height: number;
  elements: PlanElement[];
  tables: CanvasTable[];
  selectedElementId?: string | null;
  /** Draw the 50 cm grid (editor). */
  grid?: boolean;
  onTablePointerDown?: (id: string, e: React.PointerEvent) => void;
  onElementPointerDown?: (id: string, e: React.PointerEvent) => void;
  onTableActivate?: (id: string) => void;
  onBackgroundPointerDown?: (e: React.PointerEvent) => void;
  /** Extra SVG drawn on top (editor handles). */
  children?: React.ReactNode;
  className?: string;
  "aria-label": string;
}

const TONES: Record<TableTone, { fill: string; stroke: string; text: string }> = {
  free: { fill: "#ffffff", stroke: "#a8a29e", text: "#1c1917" },
  occupied: { fill: "#ffedbf", stroke: "#a36c00", text: "#1c1917" },
  ending: { fill: "#ffedd5", stroke: "#ea580c", text: "#7c2d12" },
  overdue: { fill: "#fee2e2", stroke: "#dc2626", text: "#7f1d1d" },
  billing: { fill: "#292524", stroke: "#0c0a09", text: "#ffffff" },
};

const FIXTURE: Partial<Record<PlanElement["kind"], { fill: string; stroke: string }>> = {
  wall: { fill: "#44403c", stroke: "#44403c" },
  window: { fill: "#dbe7ec", stroke: "#7b929c" },
  door: { fill: "#ffffff", stroke: "#5c635e" },
  counter: { fill: "#e7e5e4", stroke: "#78716c" },
  kitchen: { fill: "#f5f5f4", stroke: "#78716c" },
  bar: { fill: "#e7e5e4", stroke: "#78716c" },
  restroom: { fill: "#f1f5f9", stroke: "#64748b" },
  stairs: { fill: "#f5f5f4", stroke: "#78716c" },
};

const rotate = (b: { x: number; y: number; rotation: number }) => `translate(${b.x} ${b.y}) rotate(${b.rotation})`;
/** Shrinks a caption that would run past the table's edge. */
const captionFont = (text: string, w: number, font: number) => Math.max(13, Math.min(Math.max(17, font * 0.6), (w * 1.5) / text.length));
const fontFor = (w: number, h: number, scale = 0.32) => Math.max(22, Math.min(44, Math.min(w, h) * scale));

/**
 * The shop drawn to scale (SVG, 1 unit = 1 cm). Presentational: what each table
 * looks like and what happens on a tap come from the caller (live floor or editor).
 */
export const FloorPlanCanvas = forwardRef<SVGSVGElement, FloorPlanCanvasProps>(function FloorPlanCanvas(
  { width, height, elements, tables, selectedElementId, grid, onTablePointerDown, onElementPointerDown, onTableActivate,
    onBackgroundPointerDown, children, className, "aria-label": ariaLabel },
  ref,
) {
  const pad = 30;
  return (
    <svg
      ref={ref}
      viewBox={`${-pad} ${-pad} ${width + pad * 2} ${height + pad * 2}`}
      preserveAspectRatio="xMidYMid meet"
      role="group"
      aria-label={ariaLabel}
      className={cn("h-full w-full touch-none select-none", className)}
    >
      <defs>
        <pattern id="plan-grid" width="50" height="50" patternUnits="userSpaceOnUse">
          <path d="M 50 0 L 0 0 0 50" fill="none" stroke="#e7e5e4" strokeWidth="1" />
        </pattern>
      </defs>
      <rect x={0} y={0} width={width} height={height} fill={grid ? "url(#plan-grid)" : "#ffffff"}
        stroke="#292524" strokeWidth={10} onPointerDown={onBackgroundPointerDown} />

      {elements.map((e) => (
        <Element key={e.id} element={e} selected={e.id === selectedElementId} onPointerDown={onElementPointerDown} />
      ))}

      {tables.map((t) => (
        <Table key={t.id} table={t} onPointerDown={onTablePointerDown} onActivate={onTableActivate} />
      ))}

      {/* Zone names on top, so fixtures and tables never hide them. */}
      {elements.filter((e) => e.kind === "zone" && e.label).map((e) => {
        const c = corners({ ...e, w: e.w - 32, h: e.h - 36 })[3]!; // just inside the bottom-left corner
        return (
          <text key={`zone-${e.id}`} x={c.x} y={c.y} fontSize={30} fontWeight={700} fill="#57534e"
            fillOpacity={0.8} pointerEvents="none" stroke="#ffffff" strokeWidth={6} paintOrder="stroke">{e.label}</text>
        );
      })}

      {children}
    </svg>
  );
});

function Element({ element: e, selected, onPointerDown }: {
  element: PlanElement;
  selected: boolean;
  onPointerDown?: (id: string, ev: React.PointerEvent) => void;
}) {
  const down = onPointerDown ? (ev: React.PointerEvent) => onPointerDown(e.id, ev) : undefined;
  const outline = selected ? { stroke: "#1c1917", strokeWidth: 6, strokeDasharray: "12 8" } : {};
  const cursor = onPointerDown ? "cursor-move" : undefined;

  if (e.kind === "zone") {
    return (
      <g transform={rotate(e)} onPointerDown={down} className={cursor}>
        <rect x={-e.w / 2} y={-e.h / 2} width={e.w} height={e.h} fill={e.color ?? "#e0f2fe"} fillOpacity={0.25}
          stroke="#a8a29e" strokeWidth={3} strokeDasharray="16 10" {...outline} />
      </g>
    );
  }
  if (e.kind === "plant") {
    return (
      <g transform={rotate(e)} onPointerDown={down} className={cursor}>
        <ellipse rx={e.w / 2} ry={e.h / 2} fill="#b9d6c2" stroke="#5f8f70" strokeWidth={3} {...outline} />
      </g>
    );
  }
  if (e.kind === "label") {
    return (
      <g transform={rotate(e)} onPointerDown={down} className={cursor}>
        <rect x={-e.w / 2} y={-e.h / 2} width={e.w} height={e.h} fill="transparent" {...outline} />
        <text textAnchor="middle" dominantBaseline="central" fontSize={fontFor(e.w, e.h, 0.7)} fill="#44403c">{e.label}</text>
      </g>
    );
  }
  const look = FIXTURE[e.kind] ?? FIXTURE.counter!;
  return (
    <g onPointerDown={down} className={cursor}>
      <g transform={rotate(e)}>
        <rect x={-e.w / 2} y={-e.h / 2} width={e.w} height={e.h} rx={e.kind === "wall" ? 0 : 6}
          fill={look.fill} stroke={look.stroke} strokeWidth={e.kind === "wall" ? 0 : 3} {...outline} />
        {e.kind === "stairs" &&
          Array.from({ length: Math.floor(e.h / 30) }, (_, i) => (
            <line key={i} x1={-e.w / 2} x2={e.w / 2} y1={-e.h / 2 + (i + 1) * 30} y2={-e.h / 2 + (i + 1) * 30} stroke="#a8a29e" strokeWidth={2} />
          ))}
      </g>
      {e.label && (
        <text x={e.x} y={e.y} textAnchor="middle" dominantBaseline="central" fontSize={fontFor(e.w, e.h, 0.3)}
          fill="#57534e" pointerEvents="none">{e.label}</text>
      )}
    </g>
  );
}

/** Seat positions (local coordinates) around a table, for the little chairs. */
function chairs(t: PlanTable): Array<{ x: number; y: number }> {
  const n = Math.min(t.seats, 16);
  if (t.shape === "round") {
    const r = t.w / 2 + 16;
    return Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n - Math.PI / 2;
      return { x: Math.cos(a) * r, y: Math.sin(a) * r };
    });
  }
  if (t.shape === "booth") return []; // the bench is drawn instead
  const top = Math.ceil(n / 2);
  const bottom = n - top;
  const row = (count: number, y: number) =>
    Array.from({ length: count }, (_, i) => ({ x: -t.w / 2 + (t.w * (i + 0.5)) / count, y }));
  return [...row(top, -t.h / 2 - 16), ...row(bottom, t.h / 2 + 16)];
}

function Table({ table: t, onPointerDown, onActivate }: {
  table: CanvasTable;
  onPointerDown?: (id: string, e: React.PointerEvent) => void;
  onActivate?: (id: string) => void;
}) {
  const tone = TONES[t.tone ?? "free"];
  const font = fontFor(t.w, t.h);
  const interactive = !!(onActivate || onPointerDown);
  return (
    <g
      role={onActivate ? "button" : undefined}
      tabIndex={onActivate ? 0 : undefined}
      aria-label={onActivate ? `โต๊ะ ${t.label}${t.caption ? ` ${t.caption}` : ""}` : undefined}
      aria-pressed={onActivate ? !!t.selected : undefined}
      onPointerDown={onPointerDown ? (e) => onPointerDown(t.id, e) : undefined}
      onClick={onActivate ? () => onActivate(t.id) : undefined}
      onKeyDown={onActivate ? (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onActivate(t.id)) : undefined}
      opacity={t.dimmed ? 0.35 : 1}
      className={cn(interactive && "cursor-pointer outline-none focus-visible:[&_.body]:stroke-brand-600")}
    >
      <g transform={rotate(t)}>
        {chairs(t).map((c, i) => (
          <circle key={i} cx={c.x} cy={c.y} r={11} fill="#d6d3d1" />
        ))}
        {t.shape === "booth" && (
          <rect x={-t.w / 2} y={-t.h / 2 - 4} width={t.w} height={t.h * 0.3} rx={10} fill="#a8a29e" />
        )}
        {t.shape === "round" ? (
          <ellipse className="body" rx={t.w / 2} ry={t.h / 2} fill={tone.fill} stroke={t.warn ? "#dc2626" : tone.stroke}
            strokeWidth={t.selected ? 10 : 4} strokeDasharray={t.warn ? "10 6" : undefined} />
        ) : (
          <rect className="body" x={-t.w / 2} y={t.shape === "booth" ? -t.h / 2 + t.h * 0.3 : -t.h / 2} width={t.w}
            height={t.shape === "booth" ? t.h * 0.7 : t.h} rx={8} fill={tone.fill} stroke={t.warn ? "#dc2626" : tone.stroke}
            strokeWidth={t.selected ? 10 : 4} strokeDasharray={t.warn ? "10 6" : undefined} />
        )}
        {t.selected && (
          <rect x={-t.w / 2 - 30} y={-t.h / 2 - 30} width={t.w + 60} height={t.h + 60} rx={14} fill="none"
            stroke="#1c1917" strokeWidth={4} strokeDasharray="10 8" />
        )}
      </g>
      {/* Text stays upright whatever the table's rotation. */}
      <text x={t.x} y={t.caption ? t.y - font * 0.35 : t.y} textAnchor="middle" dominantBaseline="central"
        fontSize={font} fontWeight={700} fill={tone.text} pointerEvents="none">{t.label}</text>
      {t.caption && (
        <text x={t.x} y={t.y + font * 0.6} textAnchor="middle" dominantBaseline="central" fontSize={captionFont(t.caption, t.w, font)}
          fill={tone.text} pointerEvents="none">{t.caption}</text>
      )}
      {t.badge && (
        <g pointerEvents="none">
          <rect x={t.x - 70} y={t.y - t.h / 2 - 62} width={140} height={34} rx={17} fill="#059669" />
          <text x={t.x} y={t.y - t.h / 2 - 45} textAnchor="middle" dominantBaseline="central" fontSize={20} fill="#fff">{t.badge}</text>
        </g>
      )}
    </g>
  );
}
