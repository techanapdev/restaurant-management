"use client";
import { useState } from "react";
import { Icon, Tabs } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { FloorAsset, FloorTable } from "../../schema";
import { ELEMENTS, ELEMENT_GROUPS } from "./element-kinds";
import { Thumb, type PaletteItem } from "./thumb";

const TABLES: Array<PaletteItem & { kind: "table"; name: string }> = [
  { kind: "table", shape: "rect", seats: 2, name: "2 ที่" },
  { kind: "table", shape: "rect", seats: 4, name: "4 ที่" },
  { kind: "table", shape: "rect", seats: 6, name: "6 ที่" },
  { kind: "table", shape: "round", seats: 4, name: "กลม 4 ที่" },
  { kind: "table", shape: "round", seats: 8, name: "กลม 8 ที่" },
  { kind: "table", shape: "booth", seats: 4, name: "บูธ 4 ที่" },
];

type Section = "tables" | "things" | "own";

export interface EditorPaletteProps {
  unplaced: FloorTable[];
  /** Something on the plan is selected: on small screens its properties take this place. */
  covered: boolean;
  assets: FloorAsset[];
  /** From usePaletteDrag: press handlers of one tile. */
  tile: (item: PaletteItem, onAdd: () => void) => { onPointerDown: (e: React.PointerEvent) => void; onClick: () => void };
  /** Click or keyboard: put it in the middle of the plan. */
  onAdd: (item: PaletteItem) => void;
  onNewAsset: () => void;
  onEditAsset: (asset: FloorAsset) => void;
}

/** What can be put on the plan, drawn as it will look: drag a tile onto the plan, or click it. */
export function EditorPalette({ unplaced, covered, assets, tile, onAdd, onNewAsset, onEditAsset }: EditorPaletteProps) {
  const [section, setSection] = useState<Section>("tables");
  const render = (item: PaletteItem, name: string) => (
    <Tile key={item.kind === "existing" ? item.id : item.kind === "asset" ? item.asset.id : name} item={item} name={name} {...tile(item, () => onAdd(item))} />
  );
  const own = assets.filter((a) => a.active);

  return (
    <nav aria-label="เพิ่มลงผัง" className={cn("flex min-h-0 flex-col border-stone-200 bg-white max-lg:border-t lg:border-r", covered && "max-lg:hidden")}>
      <Tabs<Section> label="ชนิด" value={section} onChange={setSection}
        options={[{ value: "tables", label: "โต๊ะ" }, { value: "things", label: "ของ" }, { value: "own", label: "ของร้าน" }]} />
      {/* A row to swipe under the plan on phones and upright tablets, a column beside it otherwise. */}
      <div className="flex min-h-0 gap-4 overflow-auto p-3 max-lg:touch-pan-x lg:flex-1 lg:touch-pan-y lg:flex-col">
        {section === "tables" && (
          <>
            {unplaced.length > 0 && (
              <Group title={`ยังไม่ได้วาง ${unplaced.length}`}>
                {unplaced.map((t) => render({ kind: "existing", id: t.id, label: t.label, shape: t.layout.shape ?? "rect", seats: t.seats }, t.label))}
              </Group>
            )}
            <Group title="โต๊ะใหม่">{TABLES.map((t) => render(t, t.name))}</Group>
          </>
        )}
        {section === "things" && ELEMENT_GROUPS.map((g) => (
          <Group key={g.title} title={g.title}>{g.kinds.map((k) => render({ kind: "element", element: k }, ELEMENTS[k].label))}</Group>
        ))}
        {section === "own" && (
          <Group title="ของที่ร้านเพิ่มเอง">
            {own.map((a) => (
              <div key={a.id} className="relative">
                {render({ kind: "asset", asset: a }, a.name)}
                <button type="button" onClick={() => onEditAsset(a)} aria-label={`แก้ไข ${a.name}`}
                  className="absolute right-0 top-0 grid size-8 place-items-center rounded-md text-stone-400 hover:text-stone-800 pointer-coarse:size-11"><Icon name="edit" size={14} /></button>
              </div>
            ))}
            <button type="button" onClick={onNewAsset}
              className="flex h-24 w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-stone-300 text-sm text-stone-600 hover:border-brand-600 hover:text-brand-800 lg:w-full">
              <Icon name="plus" size={18} />เพิ่มแบบใหม่
            </button>
          </Group>
        )}
      </div>
    </nav>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="shrink-0">
      <h2 className="mb-1.5 text-xs font-medium text-stone-500">{title}</h2>
      <div className="flex gap-1 lg:grid lg:grid-cols-2">{children}</div>
    </section>
  );
}

function Tile({ item, name, onPointerDown, onClick }: {
  item: PaletteItem; name: string; onPointerDown: (e: React.PointerEvent) => void; onClick: () => void;
}) {
  return (
    <button type="button" onPointerDown={onPointerDown} onClick={onClick} data-tile={name} title={`ลากไปวางบนผัง: ${name}`}
      className="flex h-24 w-24 shrink-0 cursor-grab touch-[inherit] select-none flex-col items-center justify-end gap-1 rounded-lg px-1 pb-2 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-brand-600 active:cursor-grabbing lg:w-full">
      <Thumb item={item} className="pointer-events-none h-14 w-full" />
      <span className="w-full truncate text-center text-xs text-stone-700">{name}</span>
    </button>
  );
}
