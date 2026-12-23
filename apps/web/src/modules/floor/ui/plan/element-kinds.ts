import type { ElementKind } from "@rm/restaurant";
import type { FixtureIcon } from "./fixture-icons";

/** Built-in things for a plan: the name staff see, and the icon for those drawn as a labelled box. */
export const ELEMENTS: Record<Exclude<ElementKind, "custom">, { label: string; icon?: FixtureIcon }> = {
  zone: { label: "โซน" },
  wall: { label: "ผนัง" },
  door: { label: "ประตู" },
  window: { label: "หน้าต่าง" },
  pillar: { label: "เสา" },
  stairs: { label: "บันได" },
  label: { label: "ข้อความ" },
  counter: { label: "เคาน์เตอร์", icon: "box" },
  cashier: { label: "แคชเชียร์", icon: "register" },
  kitchen: { label: "ครัว", icon: "chef" },
  bar: { label: "บาร์", icon: "glass" },
  buffet: { label: "ไลน์บุฟเฟต์", icon: "cloche" },
  fridge: { label: "ตู้เย็น", icon: "snowflake" },
  sink: { label: "อ่างล้างมือ", icon: "drop" },
  restroom: { label: "ห้องน้ำ", icon: "restroom" },
  sofa: { label: "โซฟา" },
  screen: { label: "ทีวี" },
  plant: { label: "ต้นไม้" },
};

export type BuiltInKind = keyof typeof ELEMENTS;

export const ELEMENT_GROUPS: Array<{ title: string; kinds: BuiltInKind[] }> = [
  { title: "โครงร้าน", kinds: ["zone", "wall", "door", "window", "pillar", "stairs"] },
  { title: "จุดบริการ", kinds: ["cashier", "counter", "kitchen", "bar", "buffet", "restroom"] },
  { title: "ของตกแต่ง", kinds: ["sofa", "plant", "screen", "fridge", "sink", "label"] },
];
