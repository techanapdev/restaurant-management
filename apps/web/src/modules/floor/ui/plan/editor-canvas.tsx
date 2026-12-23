"use client";
import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { alignPoint, type Plan, type Point } from "@rm/restaurant";
import type { FloorAsset } from "../../schema";
import { FloorPlanCanvas, planPoint, turned, type CanvasTable } from "./floor-plan-canvas";

export interface EditorCanvasHandle {
  /** Plan coordinates under a point of the screen, or null when it is outside the area. */
  pointAt: (clientX: number, clientY: number) => Point | null;
}

export interface EditorCanvasProps {
  ref?: Ref<EditorCanvasHandle>;
  plan: Plan;
  assets: FloorAsset[];
  selectedId: string | null;
  /** Tables drawn with a warning outline. */
  warnIds: Set<string>;
  onSelect: (id: string | null) => void;
  /** First movement of a drag: one undo step for the whole gesture. */
  onGestureStart: () => void;
  onMove: (id: string, x: number, y: number) => void;
  onResize: (id: string, w: number, h: number) => void;
  onRotate: (id: string, rotation: number) => void;
}

type Drag = { id: string; mode: "move" | "resize" | "rotate"; dx: number; dy: number; started: boolean; round: boolean };

/** The plan with pointer editing: drag to move, corner handle to resize, top handle to turn. */
export function EditorCanvas({ ref, plan, assets, selectedId, warnIds, onSelect, onGestureStart, onMove, onResize, onRotate }: EditorCanvasProps) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [guide, setGuide] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });

  useImperativeHandle(ref, () => ({
    pointAt: (clientX, clientY) => {
      const p = planPoint(svg.current, { clientX, clientY });
      return p && p.x >= 0 && p.y >= 0 && p.x <= plan.width && p.y <= plan.height ? p : null;
    },
  }), [plan.width, plan.height]);

  const item = (id: string | null) =>
    id === null ? undefined : (plan.tables.find((t) => t.id === id) ?? plan.elements.find((e) => e.id === id));
  const selected = item(selectedId);

  function begin(id: string, mode: Drag["mode"], e: React.PointerEvent) {
    e.stopPropagation();
    const it = item(id);
    const p = planPoint(svg.current, e);
    if (!it || !p) return;
    onSelect(id);
    drag.current = { id, mode, dx: p.x - it.x, dy: p.y - it.y, started: false, round: "shape" in it && it.shape === "round" };
    svg.current?.setPointerCapture(e.pointerId);
  }

  function move(e: React.PointerEvent) {
    const d = drag.current;
    const it = d && item(d.id);
    const p = d && planPoint(svg.current, e);
    if (!d || !it || !p) return;
    if (!d.started) {
      if (d.mode === "move" && Math.hypot(p.x - d.dx - it.x, p.y - d.dy - it.y) < 5) return; // a click, not a drag
      onGestureStart();
      d.started = true;
    }
    if (d.mode === "move") {
      const to = { x: p.x - d.dx, y: p.y - d.dy };
      // Tables line up with tables; other things only follow the grid.
      const a = "seats" in it ? alignPoint(to, plan.tables.filter((t) => t.id !== d.id)) : { ...to, guideX: null, guideY: null };
      setGuide({ x: a.guideX, y: a.guideY });
      return onMove(d.id, a.x, a.y);
    }
    if (d.mode === "rotate") return onRotate(d.id, (Math.atan2(p.y - it.y, p.x - it.x) * 180) / Math.PI + 90);
    // Resize about the centre, measured in the item's own (rotated) frame.
    const r = (it.rotation * Math.PI) / 180;
    const vx = p.x - it.x;
    const vy = p.y - it.y;
    const w = 2 * Math.abs(vx * Math.cos(r) + vy * Math.sin(r));
    const h = 2 * Math.abs(-vx * Math.sin(r) + vy * Math.cos(r));
    if (d.round) onResize(d.id, Math.max(w, h), Math.max(w, h));
    else onResize(d.id, w, h);
  }

  function end(e: React.PointerEvent) {
    drag.current = null;
    setGuide({ x: null, y: null });
    if (svg.current?.hasPointerCapture(e.pointerId)) svg.current.releasePointerCapture(e.pointerId);
  }

  const tables: CanvasTable[] = plan.tables.map((t) => ({ ...t, caption: `${t.seats} ที่`, selected: t.id === selectedId, warn: warnIds.has(t.id) }));
  const isTable = !!selected && "seats" in selected;
  const gap = isTable ? 26 : 8;
  // Keep the turning handle on the plan for things standing against the top wall.
  const above = selected ? selected.y - selected.h / 2 - gap - 44 > -20 || selected.rotation !== 0 : true;

  return (
    <div className="h-full" onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <FloorPlanCanvas
        ref={svg}
        aria-label={`จัดผัง ${plan.name}`}
        width={plan.width}
        height={plan.height}
        elements={plan.elements}
        assets={assets}
        tables={tables}
        selectedElementId={selectedId}
        grid
        onTablePointerDown={(id, e) => begin(id, "move", e)}
        onElementPointerDown={(id, e) => begin(id, "move", e)}
        onBackgroundPointerDown={() => onSelect(null)}
      >
        <g stroke="#247247" strokeWidth={2} strokeDasharray="8 6" pointerEvents="none">
          {guide.x !== null && <line x1={guide.x} x2={guide.x} y1={0} y2={plan.height} />}
          {guide.y !== null && <line x1={0} x2={plan.width} y1={guide.y} y2={guide.y} />}
        </g>
        {selected && (
          <g transform={turned(selected)}>
            <Handle x={selected.w / 2 + gap} y={selected.h / 2 + gap} label="ปรับขนาด" className="cursor-nwse-resize"
              onPointerDown={(e) => begin(selected.id, "resize", e)} />
            <Handle x={0} y={above ? -selected.h / 2 - gap - 34 : selected.h / 2 + gap + 34} label="หมุน" className="cursor-grab"
              icon="M7 0a7 7 0 1 1-2.3-5.2L7-3M7-8v5H2" onPointerDown={(e) => begin(selected.id, "rotate", e)} />
          </g>
        )}
      </FloorPlanCanvas>
    </div>
  );
}

function Handle({ x, y, label, icon, className, onPointerDown }: {
  x: number; y: number; label: string; icon?: string; className: string; onPointerDown: (e: React.PointerEvent) => void;
}) {
  return (
    <g transform={`translate(${x} ${y})`} className={className} aria-label={label} onPointerDown={onPointerDown}>
      <circle r={34} fill="transparent" />
      <circle r={icon ? 17 : 11} fill="#ffffff" stroke="#247247" strokeWidth={3} />
      {icon && <path d={icon} fill="none" stroke="#247247" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />}
    </g>
  );
}
