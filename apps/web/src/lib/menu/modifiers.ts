import { baht, type ModifierGroup } from "@rm/restaurant";

/** Modifier groups as the API sends them (prices in baht). */
export interface ModifierGroupDto {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  options: Array<{ id: string; name: string; price: number }>;
}

/** API (baht) → domain (satang), once at the edge. */
export const toModifierGroups = (groups: readonly ModifierGroupDto[]): ModifierGroup[] =>
  groups.map((g) => ({ ...g, options: g.options.map((o) => ({ ...o, price: baht(o.price) })) }));

/** The groups of one item, in the item's order. */
export function groupsFor(ids: readonly string[] | undefined, all: readonly ModifierGroup[]): ModifierGroup[] {
  if (!ids?.length) return [];
  const byId = new Map(all.map((g) => [g.id, g]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}
