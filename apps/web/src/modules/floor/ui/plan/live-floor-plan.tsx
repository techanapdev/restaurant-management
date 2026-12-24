"use client";
import { useRef, useState } from "react";
import { contains, sessionClock } from "@rm/restaurant";
import { placedTable } from "../../lib/plan";
import type { FloorArea, FloorAsset, FloorSession, FloorTable } from "../../schema";
import { FloorPlanCanvas, planPoint, type CanvasTable } from "./floor-plan-canvas";
import { TableArt, type TableTone } from "./table-art";

export interface LiveFloorPlanProps {
  area: FloorArea;
  assets: FloorAsset[];
  tables: FloorTable[];
  sessions: Map<string, FloorSession>;
  now: Date;
  isSelected: (table: FloorTable) => boolean;
  isDisabled: (table: FloorTable) => boolean;
  onTap: (table: FloorTable) => void;
  /** A table was dragged onto another; leave out while dragging makes no sense. */
  onDrop?: (from: FloorTable, to: FloorTable) => void;
  /** Free tables booked soon: table id → "HH:MM". */
  bookedAt?: ReadonlyMap<string, string>;
  /** First QR orders waiting for staff: session id → how many. */
  waitingOrders?: ReadonlyMap<string, number>;
}

export function toneOf(session: FloorSession | undefined, now: Date): TableTone {
  if (!session) return "free";
  if (session.status === "billing") return "billing";
  const { state } = sessionClock(session.openedAt, session.dueAt, now);
  return state === "ok" ? "occupied" : state;
}

/** Pixels a finger may slip before a tap becomes a drag. */
const SLOP = 10;

/** The area drawn to scale with each table's live status: tap a table, or drag it onto another. */
export function LiveFloorPlan({ area, assets, tables, sessions, now, isSelected, isDisabled, onTap, onDrop, bookedAt, waitingOrders }: LiveFloorPlanProps) {
  const svg = useRef<SVGSVGElement>(null);
  const press = useRef<{ id: string; pointer: number; x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; over: string | null } | null>(null);

  const byId = new Map(tables.map((t) => [t.id, t]));
  const drawn: CanvasTable[] = tables.flatMap((t) => {
    const placed = t.areaId === area.id ? placedTable(t) : null;
    if (!placed) return [];
    const session = t.sessionId ? sessions.get(t.sessionId) : undefined;
    const left = session && session.status !== "billing" ? sessionClock(session.openedAt, session.dueAt, now).remainingMinutes : null;
    const booked = bookedAt?.get(t.id);
    const caption = !session ? (booked ? `จอง ${booked}` : `${t.seats} ที่`)
      : session.status === "billing" ? "เช็กบิล"
      : left !== null ? (left >= 0 ? `${left} นาที` : `เกิน ${-left} น.`)
      : `${session.guestsAdult + session.guestsChild} คน`;
    return [{
      ...placed, caption, tone: toneOf(session, now),
      ready: session && session.status !== "billing" ? session.readyCount : 0,
      waiting: session && waitingOrders?.get(session.id),
      selected: isSelected(t),
      dimmed: isDisabled(t),
    }];
  });
  const lifted = drag && drawn.find((t) => t.id === drag.id);

  function move(e: React.PointerEvent) {
    const p = press.current;
    if (!p || p.pointer !== e.pointerId || !onDrop) return;
    if (!dragged.current) {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < SLOP) return;
      dragged.current = true;
      svg.current?.setPointerCapture(e.pointerId);
    }
    const at = planPoint(svg.current, e);
    if (!at) return;
    const over = drawn.find((t) => t.id !== p.id && contains({ ...t, w: t.w + 40, h: t.h + 40 }, at));
    setDrag({ id: p.id, ...at, over: over?.id ?? null });
  }
  function end(e: React.PointerEvent) {
    if (press.current?.pointer !== e.pointerId) return;
    press.current = null;
    const from = drag && byId.get(drag.id), to = drag?.over ? byId.get(drag.over) : undefined;
    setDrag(null);
    if (e.type === "pointerup" && from && to) onDrop?.(from, to);
  }

  return (
    <div className="h-full" onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <FloorPlanCanvas
        ref={svg}
        aria-label={`ผัง ${area.name}`}
        width={area.width}
        height={area.height}
        elements={area.elements}
        assets={assets}
        tables={drawn}
        groups={[...sessions.values()].map((s) => s.tableIds)}
        dropTargetId={drag?.over}
        onTablePointerDown={(id, e) => {
          press.current = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY };
          dragged.current = false;
        }}
        onTableActivate={(id) => {
          if (dragged.current) { dragged.current = false; return; } // the end of a drag, not a tap
          const t = byId.get(id);
          if (t && !isDisabled(t)) onTap(t);
        }}
      >
        {drag && lifted && (
          <g transform={`translate(${drag.x} ${drag.y})`} opacity={0.85} pointerEvents="none">
            <g transform={`rotate(${lifted.rotation})`}><TableArt table={lifted} tone={lifted.tone} /></g>
            <text textAnchor="middle" dominantBaseline="central" fontSize={30} fontWeight={600}>{lifted.label}</text>
          </g>
        )}
      </FloorPlanCanvas>
    </div>
  );
}
