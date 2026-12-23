"use client";
import { useEffect, useRef, useState } from "react";
import { nextTableLabel, overlappingTables, zoneAt } from "@rm/restaurant";
import type { PlanTable, Point } from "@rm/restaurant";
import { Button, Dialog, ErrorNotice, Icon, LinkButton, Tabs, Skeleton, useConfirm, useToast } from "@/components/ui";
import * as floorApi from "./api-client";
import { usePaletteDrag } from "./hooks/use-palette-drag";
import type { FloorAsset } from "./schema";
import { useLayoutEditor } from "./hooks/use-layout-editor";
import { AssetDialog } from "./ui/plan/asset-dialog";
import { EditorCanvas, type EditorCanvasHandle } from "./ui/plan/editor-canvas";
import { EditorInspector } from "./ui/plan/editor-inspector";
import { EditorPalette } from "./ui/plan/editor-palette";
import { NumberField, TextField } from "./ui/plan/fields";
import { Thumb, type PaletteItem } from "./ui/plan/thumb";

/** Owners draw the shop to scale: areas, zones, fixtures and where each table stands. */
export function LayoutEditorScreen({ tenantId, branchId }: { tenantId: string; branchId: string }) {
  const ed = useLayoutEditor(branchId);
  const { editor, dispatch } = ed;
  const { plan, selectedId } = editor;
  const [newArea, setNewArea] = useState<{ name: string; width: number; height: number } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [assetForm, setAssetForm] = useState<{ asset: FloorAsset | null } | null>(null);
  const canvas = useRef<EditorCanvasHandle>(null);
  const confirm = useConfirm();
  const toast = useToast();
  const { drag, tile } = usePaletteDrag<PaletteItem>((item, x, y) => {
    const at = canvas.current?.pointAt(x, y);
    if (at) add(item, at);
  });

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
  function add(item: PaletteItem, at: Point) {
    const id = crypto.randomUUID();
    if (item.kind === "table") dispatch({ type: "addTable", id, shape: item.shape, seats: item.seats, at, label: nextLabel() });
    else if (item.kind === "existing") dispatch({ type: "addTable", id: item.id, shape: item.shape, seats: item.seats, at, label: item.label });
    else if (item.kind === "element") dispatch({ type: "addElement", id, kind: item.element, at });
    else dispatch({ type: "addAsset", id, asset: item.asset, at });
  }
  /** Tables only drawn here go with the drawing; saved ones are removed on the server (refused while seated or booked). */
  async function deleteTable(t: PlanTable) {
    if (!ed.floor?.tables.some((x) => x.id === t.id)) return dispatch({ type: "remove" });
    const ok = await confirm({
      title: `ลบโต๊ะ ${t.label}?`, tone: "danger", confirmLabel: "ลบโต๊ะ",
      description: "โต๊ะจะหายจากทุกหน้า และ QR ที่ติดโต๊ะจะใช้ไม่ได้ ยอดขายเดิมยังอยู่ ลบแล้วเรียกคืนไม่ได้",
    });
    if (ok && (await ed.deleteTable(t.id))) toast.success(`ลบโต๊ะ ${t.label} แล้ว`);
  }
  const centre = { x: plan.width / 2, y: plan.height / 2 };
  const table = plan.tables.find((t) => t.id === selectedId);
  const element = plan.elements.find((e) => e.id === selectedId);
  const overlaps = overlappingTables(plan.tables);
  const floorHref = `/t/${tenantId}/b/${branchId}/floor`;

  return (
    <div className="grid h-dvh grid-rows-[auto_minmax(0,1fr)]">
      <header className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-white px-4 py-2">
        <LinkButton href={floorHref} size="sm"><Icon name="chevron-left" size={16} />ผังโต๊ะ</LinkButton>
        <h1 className="font-semibold">จัดผัง {ed.floor.branchName}</h1>
        <div className="min-w-0 flex-1 [&_[role=tablist]]:border-b-0">
          {ed.floor.areas.length > 0 && (
            <Tabs label="พื้นที่" options={ed.floor.areas.map((a) => ({ value: a.id, label: a.name }))}
              value={ed.area?.id ?? ""} onChange={(id) => id && ed.selectArea(id)} />
          )}
        </div>
        <Button size="sm" variant="ghost" disabled={editor.dirty}
          title={editor.dirty ? "บันทึกหรือยกเลิกการแก้ไขก่อน" : undefined}
          onClick={() => setNewArea({ name: "", width: 10, height: 8 })}><Icon name="plus" size={16} />พื้นที่</Button>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" disabled={editor.past.length === 0} onClick={() => dispatch({ type: "undo" })} aria-label="ย้อนกลับ" title="ย้อนกลับ (⌘Z)"><Icon name="undo" size={17} /></Button>
          <Button size="sm" variant="ghost" disabled={editor.future.length === 0} onClick={() => dispatch({ type: "redo" })} aria-label="ทำซ้ำอีกครั้ง" title="ทำซ้ำอีกครั้ง (⇧⌘Z)"><Icon name="redo" size={17} /></Button>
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
        <div className="grid min-h-0 max-lg:grid-rows-[minmax(0,1fr)_auto_auto] lg:grid-cols-[216px_minmax(0,1fr)_256px]">
          <EditorPalette
            unplaced={ed.unplaced}
            covered={!!(table ?? element)}
            assets={ed.floor.assets}
            tile={tile}
            onAdd={(item) => add(item, centre)}
            onNewAsset={() => setAssetForm({ asset: null })}
            onEditAsset={(asset) => setAssetForm({ asset })}
          />
          <main className="flex min-h-0 flex-col gap-2 bg-stone-50 p-3 max-lg:order-first">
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
                ref={canvas}
                plan={plan}
                assets={ed.floor.assets}
                selectedId={selectedId}
                warnIds={overlaps}
                onSelect={(id) => dispatch({ type: "select", id })}
                onGestureStart={() => dispatch({ type: "gestureStart" })}
                onMove={(id, x, y) => dispatch({ type: "moveTo", id, x, y })}
                onResize={(id, w, h) => dispatch({ type: "resize", id, w, h })}
                onRotate={(id, rotation) => dispatch({ type: "rotateTo", id, rotation })}
              />
            </div>
            <p className="text-xs text-stone-500">{plan.width / 100} × {plan.height / 100} ม. · จุดห่างกัน 50 ซม.</p>
          </main>
          <EditorInspector
            plan={plan}
            table={table}
            element={element}
            assetName={ed.floor.assets.find((a) => a.id === element?.assetId)?.name ?? null}
            zoneName={table ? (zoneAt(table, plan.elements)?.label ?? null) : null}
            overlapCount={overlaps.size}
            onArea={(patch) => dispatch({ type: "patchArea", patch })}
            onTable={(id, patch) => dispatch({ type: "patchTable", id, patch })}
            onElement={(id, patch) => dispatch({ type: "patchElement", id, patch })}
            onRotate={(by) => dispatch({ type: "rotate", by })}
            onDuplicate={() => dispatch({ type: "duplicate", newId: crypto.randomUUID(), label: nextLabel() })}
            onRemove={() => dispatch({ type: "remove" })}
            onDeleteTable={(t) => void deleteTable(t)}
            onClose={() => dispatch({ type: "select", id: null })}
            onDeleteArea={() => setConfirmDelete(true)}
          />
        </div>
      )}

      {drag && (
        <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 opacity-90" style={{ left: drag.x, top: drag.y }}>
          <Thumb item={drag.item} className="h-24 w-32" />
        </div>
      )}

      {assetForm && (
        <AssetDialog tenantId={tenantId} asset={assetForm.asset} onClose={() => setAssetForm(null)}
          onSave={async (body) => {
            await (assetForm.asset ? floorApi.updateAsset(assetForm.asset.id, body) : floorApi.createAsset(tenantId, body));
            setAssetForm(null);
            ed.reload();
          }}
          onDelete={async () => {
            await floorApi.deleteAsset(assetForm.asset!.id);
            setAssetForm(null);
            ed.reload();
          }} />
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
