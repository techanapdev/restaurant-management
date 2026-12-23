import { ELEMENT_DEFAULTS, defaultTableSize, type TableShape } from "@rm/restaurant";
import type { FloorAsset } from "../../schema";
import type { BuiltInKind } from "./element-kinds";
import { FixtureArt } from "./fixture-art";
import { TableArt } from "./table-art";

/** Something that can be put on a plan. */
export type PaletteItem =
  | { kind: "table"; shape: TableShape; seats: number }
  | { kind: "existing"; id: string; label: string; shape: TableShape; seats: number }
  | { kind: "element"; element: BuiltInKind }
  | { kind: "asset"; asset: FloorAsset };

// Long, thin things are shown shorter and thicker than life, or they would be a hairline.
const SAMPLE: Partial<Record<BuiltInKind, { w: number; h: number }>> = {
  zone: { w: 120, h: 84 }, wall: { w: 120, h: 16 }, window: { w: 120, h: 18 }, door: { w: 90, h: 12 }, screen: { w: 110, h: 14 },
  kitchen: { w: 120, h: 90 }, restroom: { w: 100, h: 90 }, stairs: { w: 80, h: 110 }, buffet: { w: 130, h: 70 },
  counter: { w: 120, h: 64 }, cashier: { w: 120, h: 64 }, bar: { w: 120, h: 64 }, fridge: { w: 80, h: 74 }, sink: { w: 80, h: 64 }, label: { w: 110, h: 50 },
};

/** The real drawing of an item, scaled to fit a tile. */
export function Thumb({ item, className }: { item: PaletteItem; className?: string }) {
  const size = item.kind === "table" || item.kind === "existing" ? defaultTableSize(item.shape, item.seats)
    : item.kind === "asset" ? { w: item.asset.w, h: item.asset.h }
    : (SAMPLE[item.element] ?? ELEMENT_DEFAULTS[item.element]);
  const isTable = item.kind === "table" || item.kind === "existing";
  const room = isTable ? 60 : item.kind === "element" && item.element === "door" ? 90 : 16;
  const side = Math.max(size.w + room, (size.h + room) * 1.4, 90);
  const box = { x: 0, y: item.kind === "element" && item.element === "door" ? 34 : 0, ...size, rotation: 0 };
  return (
    <svg viewBox={`${-side / 2} ${-side / 2.8} ${side} ${side / 1.4}`} className={className} aria-hidden>
      {isTable ? <TableArt table={{ shape: item.shape, seats: item.seats, ...size }} />
        : item.kind === "asset" ? <FixtureArt element={{ id: "", kind: "custom", assetId: item.asset.id, label: "", color: null, ...box }} asset={item.asset} />
        : <FixtureArt element={{ id: "", kind: item.element, assetId: null, label: item.element === "label" ? "ก ข" : null, color: ELEMENT_DEFAULTS[item.element].color ?? null, ...box }} />}
    </svg>
  );
}
