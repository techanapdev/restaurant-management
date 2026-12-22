import type { ElementKind, TableShape } from "@rm/restaurant";
import type { FloorTable } from "../../schema";

const TABLES: Array<{ shape: TableShape; seats: number; label: string }> = [
  { shape: "rect", seats: 2, label: "สี่เหลี่ยม 2 ที่" },
  { shape: "rect", seats: 4, label: "สี่เหลี่ยม 4 ที่" },
  { shape: "rect", seats: 6, label: "สี่เหลี่ยม 6 ที่" },
  { shape: "round", seats: 4, label: "กลม 4 ที่" },
  { shape: "round", seats: 8, label: "กลม 8 ที่" },
  { shape: "booth", seats: 4, label: "บูธ 4 ที่" },
];

export const ELEMENT_LABELS: Record<ElementKind, string> = {
  zone: "โซน",
  wall: "ผนัง",
  door: "ประตู",
  window: "หน้าต่าง / กระจก",
  counter: "เคาน์เตอร์",
  kitchen: "ครัว",
  bar: "บาร์",
  restroom: "ห้องน้ำ",
  stairs: "บันได",
  plant: "ต้นไม้",
  label: "ข้อความ",
};

export interface EditorPaletteProps {
  unplaced: FloorTable[];
  onAddTable: (shape: TableShape, seats: number) => void;
  onAddElement: (kind: ElementKind) => void;
  onPlace: (table: FloorTable) => void;
}

/** What can be put on the plan: new tables, zones and fixtures, and tables not placed yet. */
export function EditorPalette({ unplaced, onAddTable, onAddElement, onPlace }: EditorPaletteProps) {
  const item = "w-full rounded-lg px-3 py-2 text-left text-sm ring-1 ring-stone-200 hover:bg-amber-50 hover:ring-amber-400";
  return (
    <nav aria-label="เพิ่มลงผัง" className="space-y-5 overflow-y-auto p-3">
      <section>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">โต๊ะใหม่</h2>
        <div className="grid gap-1.5">
          {TABLES.map((t) => (
            <button key={t.label} type="button" className={item} onClick={() => onAddTable(t.shape, t.seats)}>+ {t.label}</button>
          ))}
        </div>
      </section>
      {unplaced.length > 0 && (
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">ยังไม่ได้วาง ({unplaced.length})</h2>
          <div className="grid grid-cols-3 gap-1.5">
            {unplaced.map((t) => (
              <button key={t.id} type="button" className={`${item} text-center`} onClick={() => onPlace(t)} title={`วางโต๊ะ ${t.label}`}>
                {t.label}
              </button>
            ))}
          </div>
        </section>
      )}
      <section>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">โซนและสิ่งของ</h2>
        <div className="grid gap-1.5">
          {(Object.keys(ELEMENT_LABELS) as ElementKind[]).map((k) => (
            <button key={k} type="button" className={item} onClick={() => onAddElement(k)}>+ {ELEMENT_LABELS[k]}</button>
          ))}
        </div>
      </section>
    </nav>
  );
}
