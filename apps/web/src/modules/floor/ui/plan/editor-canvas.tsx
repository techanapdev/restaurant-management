"use client";
import { useRef } from "react";
import { corners, type Plan, type Point } from "@rm/restaurant";
import { FloorPlanCanvas, type CanvasTable } from "./floor-plan-canvas";

export interface EditorCanvasProps {
  plan: Plan;
  selectedId: string | null;
  /** Tables drawn with a warning outline. */
  warnIds: Set<string>;
  onSelect: (id: string | null) => void;
  /** First movement of a drag: one undo step for the whole gesture. */
  onGestureStart: () => void;
  onMove: (id: string, x: number, y: number) => void;
  onResize: (id: string, w: number, h: number) => void;
}

type Drag = { id: string; mode: "move" | "resize"; dx: number; dy: number; started: boolean; round: boolean };

/** The plan with pointer editing: drag to move, corner handle to resize. */
export function EditorCanvas({ plan, selectedId, warnIds, onSelect, onGestureStart, onMove, onResize }: EditorCanvasProps) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);

  const item = (id: string | null) =>
    id === null ? undefined : (plan.tables.find((t) => t.id === id) ?? plan.elements.find((e) => e.id === id));
  const selected = item(selectedId);

  /** Screen → plan coordinates (cm). */
  function toPlan(e: { clientX: number; clientY: number }): Point {
    const ctm = svg.current?.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  }

  function begin(id: string, mode: Drag["mode"], e: React.PointerEvent) {
    e.stopPropagation();
    const it = item(id);
    if (!it) return;
    onSelect(id);
    const p = toPlan(e);
    drag.current = { id, mode, dx: p.x - it.x, dy: p.y - it.y, started: false, round: "shape" in it && it.shape === "round" };
    svg.current?.setPointerCapture(e.pointerId);
  }

  function move(e: React.PointerEvent) {
    const d = drag.current;
    const it = d && item(d.id);
    if (!d || !it) return;
    if (!d.started) {
      onGestureStart();
      d.started = true;
    }
    const p = toPlan(e);
    if (d.mode === "move") return onMove(d.id, p.x - d.dx, p.y - d.dy);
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
    if (svg.current?.hasPointerCapture(e.pointerId)) svg.current.releasePointerCapture(e.pointerId);
  }

  const tables: CanvasTable[] = plan.tables.map((t) => ({ ...t, selected: t.id === selectedId, warn: warnIds.has(t.id) }));
  const handle = selected ? corners(selected)[2]! : null;

  return (
    <div className="h-full" onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <FloorPlanCanvas
        ref={svg}
        aria-label={`แก้ผัง ${plan.name}`}
        width={plan.width}
        height={plan.height}
        elements={plan.elements}
        tables={tables}
        selectedElementId={selectedId}
        grid
        onTablePointerDown={(id, e) => begin(id, "move", e)}
        onElementPointerDown={(id, e) => begin(id, "move", e)}
        onBackgroundPointerDown={() => onSelect(null)}
      >
        {selected && handle && (
          <circle
            cx={handle.x}
            cy={handle.y}
            r={16}
            fill="#ffffff"
            stroke="#1c1917"
            strokeWidth={5}
            className="cursor-nwse-resize"
            aria-label="ปรับขนาด"
            onPointerDown={(e) => begin(selected.id, "resize", e)}
          />
        )}
      </FloorPlanCanvas>
    </div>
  );
}
