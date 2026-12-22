import type { Satang } from './money';

/** A brand's modifier group as menus show it (prices in satang). */
export interface ModifierGroup {
  id: string;
  name: string;
  /** 0 = optional; 1+ = the customer must pick at least this many. */
  minSelect: number;
  maxSelect: number;
  options: Array<{ id: string; name: string; price: Satang }>;
}

/** One chosen option, carried on a cart line. */
export interface ChosenModifier {
  groupId: string;
  optionId: string;
  name: string;
  price: Satang;
}

/** What to tell the customer about a group: "เลือก 1 อย่าง", "ไม่บังคับ เลือกได้ถึง 2". */
export function groupRule(g: Pick<ModifierGroup, 'minSelect' | 'maxSelect'>): string {
  if (g.minSelect === 0) return g.maxSelect === 1 ? 'ไม่บังคับ' : `ไม่บังคับ เลือกได้ถึง ${g.maxSelect}`;
  if (g.minSelect === g.maxSelect) return `เลือก ${g.minSelect} อย่าง`;
  return `เลือก ${g.minSelect}-${g.maxSelect} อย่าง`;
}

/**
 * Check a choice against an item's groups, as the database will. Returns
 * a message per group that is not satisfied (empty when the choice is valid).
 */
export function checkModifierChoice(groups: readonly ModifierGroup[], chosenIds: readonly string[]): Record<string, string> {
  const chosen = new Set(chosenIds);
  const errors: Record<string, string> = {};
  for (const g of groups) {
    const n = g.options.filter((o) => chosen.has(o.id)).length;
    if (n < g.minSelect || n > g.maxSelect) errors[g.id] = `${g.name}: ${groupRule(g)}`;
  }
  return errors;
}

/**
 * Toggle an option. A single-choice group behaves like radio buttons; a
 * multi-choice group refuses picks beyond its maximum.
 */
export function toggleModifier(group: ModifierGroup, chosenIds: readonly string[], optionId: string): string[] {
  const inGroup = new Set(group.options.map((o) => o.id));
  const mine = chosenIds.filter((id) => inGroup.has(id));
  const others = chosenIds.filter((id) => !inGroup.has(id));
  if (mine.includes(optionId)) return [...others, ...mine.filter((id) => id !== optionId)];
  if (group.maxSelect === 1) return [...others, optionId];
  if (mine.length >= group.maxSelect) return [...chosenIds];
  return [...others, ...mine, optionId];
}

/** The chosen options in menu order, ready for a cart line. */
export function chosenModifiers(groups: readonly ModifierGroup[], chosenIds: readonly string[]): ChosenModifier[] {
  const chosen = new Set(chosenIds);
  return groups.flatMap((g) =>
    g.options.filter((o) => chosen.has(o.id)).map((o) => ({ groupId: g.id, optionId: o.id, name: o.name, price: o.price })),
  );
}

export const modifiersPrice = (mods: readonly ChosenModifier[]): Satang => mods.reduce((s, m) => s + m.price, 0);

/** "ชาไทยเย็น · หวานน้อย" — the name the kitchen and the bill show (matches the database). */
export const withModifiers = (name: string, mods: readonly Pick<ChosenModifier, 'name'>[]): string =>
  mods.length === 0 ? name : `${name} · ${mods.map((m) => m.name).join(', ')}`;

/** Same item with the same choices stacks on one cart line. */
export const modifierKey = (mods: readonly Pick<ChosenModifier, 'optionId'>[]): string =>
  mods.map((m) => m.optionId).sort().join(',');
