import type { Plan, PlanElement, PlanTable, TableShape } from "@rm/restaurant";
import { Button, Icon } from "@/components/ui";
import { ELEMENTS } from "./element-kinds";
import { NumberField, TextField } from "./fields";

const SHAPES: Array<{ value: TableShape; label: string }> = [
  { value: "rect", label: "เหลี่ยม" },
  { value: "round", label: "กลม" },
  { value: "booth", label: "บูธ" },
];
/** Quiet tints that keep the tables readable on top. */
const ZONE_COLORS = [["#e0f2fe", "ฟ้า"], ["#dcfce7", "เขียว"], ["#fef3c7", "เหลือง"], ["#fde8e4", "ชมพู"], ["#ece7f6", "ม่วง"], ["#e7e9e7", "เทา"]] as const;

export interface EditorInspectorProps {
  plan: Plan;
  table: PlanTable | undefined;
  element: PlanElement | undefined;
  /** Name of the selected own asset. */
  assetName: string | null;
  /** Zone the selected table stands in. */
  zoneName: string | null;
  overlapCount: number;
  onArea: (patch: Partial<Pick<Plan, "name" | "width" | "height">>) => void;
  onTable: (id: string, patch: Partial<Omit<PlanTable, "id">>) => void;
  onElement: (id: string, patch: Partial<Omit<PlanElement, "id">>) => void;
  onRotate: (by: number) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onDeleteTable: (table: PlanTable) => void;
  onDeleteArea: () => void;
  onClose: () => void;
}

/** Properties of the selection, or of the area when nothing is selected. */
export function EditorInspector(p: EditorInspectorProps) {
  const { plan, table, element } = p;
  const item = table ?? element;
  const kindName = element && (element.kind === "custom" ? (p.assetName ?? "ของร้าน") : ELEMENTS[element.kind].label);

  return (
    // On small screens it covers the palette only while something is selected.
    <aside aria-label="คุณสมบัติ" className={`space-y-5 overflow-y-auto border-stone-200 bg-white p-4 max-lg:border-t lg:border-l ${item ? "max-lg:max-h-[45dvh]" : "max-lg:hidden"}`}>
      {p.overlapCount > 0 && <p role="status" className="text-sm text-red-700">มีโต๊ะทับกัน {p.overlapCount} ตัว (เส้นประสีแดง)</p>}

      {!item && (
        <section className="space-y-3">
          <h2 className="font-semibold">{plan.name}</h2>
          <TextField label="ชื่อพื้นที่" value={plan.name} maxLength={60} onCommit={(name) => name && p.onArea({ name })} />
          <div className="grid grid-cols-2 gap-2">
            <NumberField label="กว้าง" unit="ม." value={plan.width / 100} min={2} max={200} step={0.1} onCommit={(m) => p.onArea({ width: Math.round(m * 100) })} />
            <NumberField label="ยาว" unit="ม." value={plan.height / 100} min={2} max={200} step={0.1} onCommit={(m) => p.onArea({ height: Math.round(m * 100) })} />
          </div>
          <p className="text-sm text-stone-500">ลากของจากแถบเครื่องมือมาวางบนผัง แตะของบนผังเพื่อแก้ ลากเพื่อย้าย</p>
          <Button variant="ghost" size="sm" className="-ml-3 text-red-700!" onClick={p.onDeleteArea}><Icon name="trash" size={16} />ลบพื้นที่นี้</Button>
        </section>
      )}

      {item && (
        <>
          <header className="flex items-center justify-between gap-2">
            <h2 className="min-w-0 truncate font-semibold">{table ? `โต๊ะ ${table.label}` : kindName}</h2>
            <button type="button" onClick={p.onClose} aria-label="ปิด" className="grid size-9 place-items-center rounded-lg text-stone-400 hover:bg-stone-100 pointer-coarse:size-11"><Icon name="x" size={18} /></button>
          </header>
          <div className="flex gap-1">
            <Tool icon="rotate-left" label="หมุนซ้าย 90°" onClick={() => p.onRotate(-90)} />
            <Tool icon="rotate-right" label="หมุนขวา 90°" onClick={() => p.onRotate(90)} />
            <Tool icon="copy" label="ทำซ้ำ" onClick={p.onDuplicate} />
            <Tool icon="trash" label={table ? "เอาออกจากผัง" : "ลบ"} onClick={p.onRemove} />
          </div>
        </>
      )}

      {table && (
        <section className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <TextField label="ชื่อโต๊ะ" value={table.label} maxLength={20} onCommit={(label) => label && p.onTable(table.id, { label })} />
            <NumberField label="ที่นั่ง" value={table.seats} min={1} max={50} onCommit={(seats) => p.onTable(table.id, { seats })} />
          </div>
          <div role="group" aria-label="รูปทรง" className="grid grid-cols-3 gap-1 rounded-lg bg-stone-100 p-1">
            {SHAPES.map((s) => (
              <button key={s.value} type="button" aria-pressed={table.shape === s.value}
                className="h-8 rounded-md text-sm text-stone-600 aria-pressed:bg-white aria-pressed:font-medium aria-pressed:text-stone-900 pointer-coarse:h-11"
                onClick={() => p.onTable(table.id, s.value === "round" ? { shape: s.value, h: table.w } : { shape: s.value })}>
                {s.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {element && element.kind !== "wall" && (
        <TextField label={element.kind === "label" ? "ข้อความ" : "ชื่อที่แสดง (ไม่ใส่ก็ได้)"} value={element.label ?? ""} maxLength={60}
          onCommit={(label) => p.onElement(element.id, { label: label || null })} />
      )}
      {element?.kind === "zone" && (
        <div role="group" aria-label="สีโซน" className="flex flex-wrap gap-2">
          {ZONE_COLORS.map(([hex, name]) => (
            <button key={hex} type="button" aria-label={name} aria-pressed={element.color === hex} style={{ backgroundColor: hex }}
              onClick={() => p.onElement(element.id, { color: hex })}
              className="size-8 rounded-md border border-stone-300 aria-pressed:outline-2 aria-pressed:outline-offset-2 aria-pressed:outline-brand-600 pointer-coarse:size-11" />
          ))}
        </div>
      )}

      {item && (
        <div className="grid grid-cols-3 gap-2">
          <NumberField label="กว้าง (ซม.)" value={Math.round(item.w)} min={table ? 30 : 5} max={table ? 1000 : 20000}
            onCommit={(w) => (table ? p.onTable(table.id, table.shape === "round" ? { w, h: w } : { w }) : p.onElement(item.id, { w }))} />
          <NumberField label="ยาว (ซม.)" value={Math.round(item.h)} min={table ? 30 : 5} max={table ? 1000 : 20000}
            onCommit={(h) => (table ? p.onTable(table.id, table.shape === "round" ? { w: h, h } : { h }) : p.onElement(item.id, { h }))} />
          <NumberField label="หมุน (°)" value={item.rotation} min={0} max={359}
            onCommit={(r) => (table ? p.onTable(table.id, { rotation: Math.round(r) }) : p.onElement(item.id, { rotation: Math.round(r) }))} />
        </div>
      )}

      {table && (
        <section className="space-y-2 border-t border-stone-200 pt-4 text-sm text-stone-500">
          <p>โซน: {p.zoneName ?? plan.name}</p>
          <Button variant="ghost" size="sm" className="-ml-3 text-red-700!" onClick={() => p.onDeleteTable(table)}><Icon name="trash" size={16} />ลบโต๊ะนี้ออกจากร้าน</Button>
        </section>
      )}
    </aside>
  );
}

function Tool({ icon, label, onClick }: { icon: React.ComponentProps<typeof Icon>["name"]; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label}
      className="grid h-9 flex-1 place-items-center rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-100 pointer-coarse:h-11">
      <Icon name={icon} size={17} />
    </button>
  );
}
