import type { Plan, PlanElement, PlanTable, TableShape } from "@rm/restaurant";
import { Button } from "@/components/ui";
import { ELEMENT_LABELS } from "./editor-palette";
import { NumberField, TextField } from "./fields";

const SHAPES: Array<{ value: TableShape; label: string }> = [
  { value: "rect", label: "สี่เหลี่ยม" },
  { value: "round", label: "กลม" },
  { value: "booth", label: "บูธ" },
];

export interface EditorInspectorProps {
  plan: Plan;
  table: PlanTable | undefined;
  element: PlanElement | undefined;
  /** Zone the selected table stands in. */
  zoneName: string | null;
  overlapCount: number;
  onArea: (patch: Partial<Pick<Plan, "name" | "width" | "height">>) => void;
  onTable: (id: string, patch: Partial<Omit<PlanTable, "id">>) => void;
  onElement: (id: string, patch: Partial<Omit<PlanElement, "id">>) => void;
  onRotate: (by: number) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onDeleteArea: () => void;
}

/** Properties of the selection, or of the area when nothing is selected. */
export function EditorInspector(p: EditorInspectorProps) {
  const { plan, table, element } = p;
  const item = table ?? element;

  return (
    <aside aria-label="คุณสมบัติ" className="space-y-4 overflow-y-auto bg-white p-4">
      {p.overlapCount > 0 && (
        <p role="status" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          มีโต๊ะทับกัน {p.overlapCount} ตัว (เส้นประสีแดง)
        </p>
      )}

      {!item && (
        <section className="space-y-3">
          <h2 className="font-semibold">พื้นที่</h2>
          <TextField label="ชื่อ" value={plan.name} maxLength={60} onCommit={(name) => name && p.onArea({ name })} />
          <div className="grid grid-cols-2 gap-2">
            <NumberField label="กว้าง" unit="ม." value={plan.width / 100} min={2} max={200} step={0.1}
              onCommit={(m) => p.onArea({ width: Math.round(m * 100) })} />
            <NumberField label="ยาว" unit="ม." value={plan.height / 100} min={2} max={200} step={0.1}
              onCommit={(m) => p.onArea({ height: Math.round(m * 100) })} />
          </div>
          <p className="text-xs text-stone-500">
            ลากเพื่อย้าย จับวงกลมที่มุมเพื่อปรับขนาด · ลูกศรเลื่อนทีละ 10 ซม. (Shift 50) · R หมุน · Delete ลบ · ⌘Z ย้อนกลับ · ⌘D ทำซ้ำ
          </p>
          <Button variant="ghost" size="sm" className="text-red-700" onClick={p.onDeleteArea}>ลบพื้นที่นี้…</Button>
        </section>
      )}

      {table && (
        <section className="space-y-3">
          <h2 className="font-semibold">โต๊ะ {table.label}</h2>
          <p className="text-sm text-stone-500">โซน: {p.zoneName ?? `${plan.name} (ไม่อยู่ในโซน)`}</p>
          <div className="grid grid-cols-2 gap-2">
            <TextField label="ชื่อโต๊ะ" value={table.label} maxLength={20} onCommit={(label) => label && p.onTable(table.id, { label })} />
            <NumberField label="ที่นั่ง" value={table.seats} min={1} max={50} onCommit={(seats) => p.onTable(table.id, { seats })} />
          </div>
          <fieldset>
            <legend className="text-xs text-stone-500">รูปทรง</legend>
            <div className="mt-1 flex gap-1">
              {SHAPES.map((s) => (
                <button key={s.value} type="button" aria-pressed={table.shape === s.value}
                  className="flex-1 rounded-md py-1.5 text-sm ring-1 ring-stone-300 aria-pressed:bg-stone-900 aria-pressed:text-white"
                  onClick={() => p.onTable(table.id, s.value === "round" ? { shape: s.value, h: table.w } : { shape: s.value })}>
                  {s.label}
                </button>
              ))}
            </div>
          </fieldset>
        </section>
      )}

      {element && (
        <section className="space-y-3">
          <h2 className="font-semibold">{ELEMENT_LABELS[element.kind]}</h2>
          {element.kind !== "wall" && element.kind !== "plant" && (
            <TextField label="ชื่อที่แสดง" value={element.label ?? ""} maxLength={60}
              onCommit={(label) => p.onElement(element.id, { label: label || null })} />
          )}
          {element.kind === "zone" && (
            <label className="block text-xs text-stone-500">
              สีโซน
              <input type="color" value={element.color ?? "#e0f2fe"} className="mt-0.5 block h-9 w-full"
                onChange={(e) => p.onElement(element.id, { color: e.currentTarget.value })} />
            </label>
          )}
        </section>
      )}

      {item && (
        <section className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <NumberField label="กว้าง" unit="ซม." value={Math.round(item.w)} min={5} max={20000}
              onCommit={(w) => (table ? p.onTable(table.id, table.shape === "round" ? { w, h: w } : { w }) : p.onElement(item.id, { w }))} />
            <NumberField label="ยาว" unit="ซม." value={Math.round(item.h)} min={5} max={20000}
              onCommit={(h) => (table ? p.onTable(table.id, table.shape === "round" ? { w: h, h } : { h }) : p.onElement(item.id, { h }))} />
          </div>
          <div>
            <span className="text-xs text-stone-500">หมุน ({item.rotation}°)</span>
            <div className="mt-1 grid grid-cols-4 gap-1">
              {[-90, -15, 15, 90].map((by) => (
                <Button key={by} size="sm" variant="secondary" onClick={() => p.onRotate(by)}>{by > 0 ? `+${by}` : by}°</Button>
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={p.onDuplicate}>ทำซ้ำ</Button>
            <Button size="sm" variant="ghost" className="text-red-700" onClick={p.onRemove}>
              {table ? "เอาออกจากผัง" : "ลบ"}
            </Button>
          </div>
          {table && <p className="text-xs text-stone-500">เอาออกจากผังแล้วโต๊ะยังใช้งานได้ อยู่ในรายการ “ยังไม่ได้วาง”</p>}
        </section>
      )}
    </aside>
  );
}
