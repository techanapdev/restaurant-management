"use client";
import { useCallback, useEffect, useReducer, useState } from "react";
import { editorReducer, initialEditor, type Plan } from "@rm/restaurant";
import { failureStatus } from "@/lib/api/client";
import { useLiveQuery } from "@/hooks/use-live-query";
import * as floorApi from "../api-client";
import { placedTable } from "../lib/plan";
import type { CreateAreaBody, FloorArea, FloorTable, SaveAreaBody } from "../schema";

const EMPTY: Plan = { name: "", width: 1000, height: 800, tables: [], elements: [] };

export function planFromArea(area: FloorArea, tables: FloorTable[]): Plan {
  return {
    name: area.name,
    width: area.width,
    height: area.height,
    elements: area.elements,
    tables: tables.flatMap((t) => (t.areaId === area.id ? (placedTable(t) ?? []) : [])),
  };
}

export function toSaveBody(plan: Plan, version: number): SaveAreaBody {
  const r = Math.round;
  return {
    version,
    name: plan.name.trim(),
    width: r(plan.width),
    height: r(plan.height),
    elements: plan.elements.map((e) => ({ ...e, x: r(e.x), y: r(e.y), w: r(e.w), h: r(e.h), rotation: r(e.rotation) })),
    tables: plan.tables.map((t) => ({ ...t, x: r(t.x), y: r(t.y), w: r(t.w), h: r(t.h), rotation: r(t.rotation) })),
  };
}

/**
 * The floor plan editor's data: the branch floor, the area being edited (with
 * undo/redo), and save / create / delete. Edits are kept local until "save",
 * which sends the version they started from (409 = someone saved first).
 */
export function useLayoutEditor(branchId: string) {
  const { data: floor, error, setError, reload } = useLiveQuery(
    `layout:${branchId}`,
    (signal) => floorApi.fetchFloor(branchId, signal),
    null,
    60_000,
  );
  const [areaId, setAreaId] = useState<string | null>(null);
  const [editor, dispatch] = useReducer(editorReducer, initialEditor(EMPTY));
  // Which area@version the editor holds.
  const [loaded, setLoaded] = useState<{ areaId: string; version: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);

  const area = floor?.areas.find((a) => a.id === (areaId ?? floor.areas[0]?.id)) ?? null;

  // Take the server's drawing whenever it's newer and nothing local would be lost.
  // (Adjusting state while rendering: https://react.dev/learn/you-might-not-need-an-effect)
  if (floor && area && !editor.dirty && (loaded?.areaId !== area.id || loaded.version !== area.version)) {
    setLoaded({ areaId: area.id, version: area.version });
    dispatch({ type: "load", plan: planFromArea(area, floor.tables) });
  }
  if (floor && !area && loaded) setLoaded(null);

  /** Someone else saved this area while there are unsaved edits here. */
  const stale = !!area && !!loaded && loaded.areaId === area.id && area.version !== loaded.version;

  // Don't lose unsaved edits to a closed tab.
  useEffect(() => {
    if (!editor.dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [editor.dirty]);

  const call = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      setBusy(true);
      try {
        const out = await fn();
        setError(null);
        return out;
      } catch (err) {
        if (failureStatus(err) === 409) setConflict(true);
        setError(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ");
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [setError],
  );

  async function save() {
    if (!area || !loaded) return;
    const saved = await call(() => floorApi.saveArea(area.id, toSaveBody(editor.plan, loaded.version)));
    if (saved) {
      setLoaded({ areaId: area.id, version: saved.version });
      dispatch({ type: "saved" });
      reload();
    }
  }

  /** Throw away local edits and take the server's drawing. */
  function discard() {
    setConflict(false);
    setError(null);
    dispatch({ type: "saved" });
    setLoaded(null);
    reload();
  }

  function selectArea(id: string) {
    if (editor.dirty) return; // the screen asks to save or discard first
    setAreaId(id);
  }

  async function createArea(body: CreateAreaBody) {
    const created = await call(() => floorApi.createArea(branchId, body));
    if (created) {
      setAreaId(created.id);
      reload();
    }
    return !!created;
  }

  async function deleteArea() {
    if (!area) return;
    const done = await call(() => floorApi.deleteArea(area.id));
    if (done) {
      dispatch({ type: "saved" });
      setAreaId(null);
      setLoaded(null);
      reload();
    }
  }

  /** Remove a saved table from the branch for good. */
  async function deleteTable(id: string) {
    const done = await call(() => floorApi.deleteTable(id));
    if (done) {
      dispatch({ type: "forgetTable", id });
      reload();
    }
    return !!done;
  }

  // Branch tables not drawn anywhere (and not already added to this drawing).
  const onPlan = new Set(editor.plan.tables.map((t) => t.id));
  const unplaced = (floor?.tables ?? []).filter((t) => !onPlan.has(t.id) && (t.areaId === null || t.areaId === area?.id));

  return {
    floor, area, editor, dispatch, unplaced, busy, error, conflict, stale,
    save, discard, selectArea, createArea, deleteArea, deleteTable, reload, dismissError: () => setError(null),
  };
}
