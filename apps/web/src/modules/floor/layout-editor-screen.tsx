"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { nextTableLabel, overlappingTables, zoneAt } from "@rm/restaurant";
import { Button, Dialog, ErrorNotice, PillTabs, Skeleton } from "@/components/ui";
import { useLayoutEditor } from "./hooks/use-layout-editor";
import { EditorCanvas } from "./ui/plan/editor-canvas";
import { EditorInspector } from "./ui/plan/editor-inspector";
import { EditorPalette } from "./ui/plan/editor-palette";
import { NumberField, TextField } from "./ui/plan/fields";

/** Owners draw the shop to scale: areas, zones, fixtures and where each table stands. */
export function LayoutEditorScreen({ tenantId, branchId }: { tenantId: string; branchId: string }) {
  const ed = useLayoutEditor(branchId);
  const { editor, dispatch } = ed;
  const { plan, selectedId } = editor;
  const [newArea, setNewArea] = useState<{ name: string; width: number; height: number } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Keyboard: nudge, rotate, delete, undo/redo, duplicate (not while typing in a field).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=true], dialog")) return;
      const mod = e.metaKey || e.ctrlKey;
      const step = e.shiftKey ? 50 : 10;
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (mod && e.key.toLowerCase() === "z") dispatch({ type: e.shiftKey ? "redo" : "undo" });
      else if (mod && e.key.toLowerCase() === "y") dispatch({ type: "redo" });
      else if (mod && e.key.toLowerCase() === "d") dispatch({ type: "duplicate", newId: crypto.randomUUID(), label: nextLabel() });
      else if (e.key in arrows) dispatch({ type: "nudge", dx: arrows[e.key]![0], dy: arrows[e.key]![1] });
      else if (e.key === "Delete" || e.key === "Backspace") dispatch({ type: "remove" });
      else if (e.key.toLowerCase() === "r" && !mod) dispatch({ type: "rotate", by: e.shiftKey ? -15 : 15 });
      else if (e.key === "Escape") dispatch({ type: "select", id: null });
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!ed.floor) {
    return ed.error ? <div className="m-6"><ErrorNotice message={ed.error} onRetry={ed.dismissError} /></div> : <Skeleton className="m-6 h-[80vh]" />;
  }

  /** Next free "T<n>" across the whole branch, so a new table never clashes. */
  function nextLabel() {
    return nextTableLabel([...(ed.floor?.tables ?? []).map((t) => t.label), ...plan.tables.map((t) => t.label)]);
  }
  const centre = { x: plan.width / 2, y: plan.height / 2 };
  const table = plan.tables.find((t) => t.id === selectedId);
  const element = plan.elements.find((e) => e.id === selectedId);
  const overlaps = overlappingTables(plan.tables);
  const floorHref = `/t/${tenantId}/b/${branchId}/floor`;

  return (
    <div className="grid h-dvh grid-rows-[auto_1fr]">
      <header className="flex flex-wrap items-center gap-3 border-b border-stone-200 bg-white px-4 py-3">
        <Link href={floorHref} className="rounded-lg px-2 py-1 text-sm text-amber-800 ring-1 ring-amber-300 hover:bg-amber-50">← ผังโต๊ะ</Link>
        <h1 className="text-lg font-semibold">{ed.floor.branchName} · แก้ผังร้าน</h1>
        <div className="min-w-0 flex-1">
          {ed.floor.areas.length > 0 && (
            <PillTabs label="พื้นที่" options={ed.floor.areas.map((a) => ({ value: a.id, label: a.name }))}
              value={ed.area?.id ?? ""} onChange={(id) => id && ed.selectArea(id)} />
          )}
        </div>
        <Button size="sm" variant="secondary" disabled={editor.dirty}
          title={editor.dirty ? "บันทึกหรือยกเลิกการแก้ไขก่อน" : undefined}
          onClick={() => setNewArea({ name: "", width: 10, height: 8 })}>+ พื้นที่</Button>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" disabled={editor.past.length === 0} onClick={() => dispatch({ type: "undo" })} aria-label="ย้อนกลับ">↶</Button>
          <Button size="sm" variant="ghost" disabled={editor.future.length === 0} onClick={() => dispatch({ type: "redo" })} aria-label="ทำซ้ำอีกครั้ง">↷</Button>
        </div>
        {editor.dirty && <Button size="sm" variant="ghost" onClick={ed.discard}>ยกเลิกการแก้ไข</Button>}
        <Button disabled={!editor.dirty || ed.busy || !ed.area} onClick={() => void ed.save()}>
          {ed.busy ? "กำลังบันทึก…" : editor.dirty ? "บันทึกผัง" : "บันทึกแล้ว"}
        </Button>
      </header>

      {!ed.area ? (
        <div className="m-auto max-w-md space-y-3 p-6 text-center">
          <h2 className="text-lg font-semibold">ยังไม่มีผังร้าน</h2>
          <p className="text-stone-600">เริ่มจากสร้างพื้นที่ (เช่น ชั้น 1 หรือระเบียง) ตามขนาดจริง แล้ววางโต๊ะ โซน และสิ่งของในร้าน</p>
          <Button onClick={() => setNewArea({ name: "ชั้น 1", width: 10, height: 8 })}>สร้างพื้นที่แรก</Button>
        </div>
      ) : (
        <div className="grid min-h-0 grid-cols-[200px_1fr_280px]">
          <EditorPalette
            unplaced={ed.unplaced}
            onAddTable={(shape, seats) => dispatch({ type: "addTable", id: crypto.randomUUID(), shape, seats, at: centre, label: nextLabel() })}
            onAddElement={(kind) => dispatch({ type: "addElement", id: crypto.randomUUID(), kind, at: centre })}
            onPlace={(t) => dispatch({ type: "addTable", id: t.id, shape: t.layout.shape ?? "rect", seats: t.seats, at: centre, label: t.label })}
          />
          <main className="flex min-h-0 flex-col gap-2 bg-stone-100 p-3">
            {(ed.error || ed.stale) && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-800">
                <span>{ed.stale ? "มีคนบันทึกผังนี้ไปแล้วระหว่างที่คุณแก้" : ed.error}</span>
                {(ed.conflict || ed.stale) ? (
                  <Button size="sm" variant="secondary" onClick={ed.discard}>โหลดผังล่าสุด (ทิ้งการแก้ไขนี้)</Button>
                ) : (
                  <Button size="sm" variant="ghost" onClick={ed.dismissError}>ปิด</Button>
                )}
              </div>
            )}
            <div className="min-h-0 flex-1">
              <EditorCanvas
                plan={plan}
                selectedId={selectedId}
                warnIds={overlaps}
                onSelect={(id) => dispatch({ type: "select", id })}
                onGestureStart={() => dispatch({ type: "gestureStart" })}
                onMove={(id, x, y) => dispatch({ type: "moveTo", id, x, y })}
                onResize={(id, w, h) => dispatch({ type: "resize", id, w, h })}
              />
            </div>
            <p className="text-xs text-stone-500">{plan.width / 100} × {plan.height / 100} ม. · กริด 50 ซม. · ยึดทีละ 10 ซม.</p>
          </main>
          <EditorInspector
            plan={plan}
            table={table}
            element={element}
            zoneName={table ? (zoneAt(table, plan.elements)?.label ?? null) : null}
            overlapCount={overlaps.size}
            onArea={(patch) => dispatch({ type: "patchArea", patch })}
            onTable={(id, patch) => dispatch({ type: "patchTable", id, patch })}
            onElement={(id, patch) => dispatch({ type: "patchElement", id, patch })}
            onRotate={(by) => dispatch({ type: "rotate", by })}
            onDuplicate={() => dispatch({ type: "duplicate", newId: crypto.randomUUID(), label: nextLabel() })}
            onRemove={() => dispatch({ type: "remove" })}
            onDeleteArea={() => setConfirmDelete(true)}
          />
        </div>
      )}

      {newArea && (
        <Dialog open title="เพิ่มพื้นที่" onClose={() => setNewArea(null)}>
          <form className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            void ed.createArea({ name: newArea.name, width: Math.round(newArea.width * 100), height: Math.round(newArea.height * 100) })
              .then((ok) => ok && setNewArea(null));
          }}>
            <TextField label="ชื่อ (เช่น ชั้น 2, ระเบียง)" value={newArea.name} maxLength={60} onCommit={(name) => setNewArea({ ...newArea, name })} />
            <div className="grid grid-cols-2 gap-2">
              <NumberField label="กว้าง" unit="ม." value={newArea.width} min={2} max={200} step={0.1} onCommit={(width) => setNewArea({ ...newArea, width })} />
              <NumberField label="ยาว" unit="ม." value={newArea.height} min={2} max={200} step={0.1} onCommit={(height) => setNewArea({ ...newArea, height })} />
            </div>
            {ed.error && <p role="alert" className="text-sm text-red-700">{ed.error}</p>}
            <Button type="submit" className="w-full" disabled={ed.busy || !newArea.name.trim()}>สร้าง</Button>
          </form>
        </Dialog>
      )}

      {confirmDelete && ed.area && (
        <Dialog open title={`ลบพื้นที่ ${ed.area.name}?`} onClose={() => setConfirmDelete(false)}>
          <p className="text-stone-700">โซนและสิ่งของในพื้นที่นี้จะถูกลบ ส่วนโต๊ะยังอยู่และย้ายไปที่ “ยังไม่ได้วาง”</p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>ยกเลิก</Button>
            <Button variant="danger" disabled={ed.busy} onClick={() => void ed.deleteArea().then(() => setConfirmDelete(false))}>ลบพื้นที่</Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
