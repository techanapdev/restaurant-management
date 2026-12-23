/** "Baan Suan Café" → "baan-suan-cafe"; empty when the name has too few Latin letters to use (most Thai names). */
export function slugFrom(name: string): string {
  const s = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
  return s.length >= 3 ? s : "";
}

export interface OfferedPlan {
  key: string;
  branch_quota: number;
  /** Hidden plans (deals) are chosen by a person, never suggested. */
  published: boolean;
}

/** The plan they asked for, or the smallest on sale that holds all their branches (the largest when none does). */
export function planFor(asked: string | null, branches: number | null, plans: readonly OfferedPlan[]): string | undefined {
  if (asked && plans.some((p) => p.key === asked)) return asked;
  const bySize = plans.filter((p) => p.published).sort((a, b) => a.branch_quota - b.branch_quota);
  return (bySize.find((p) => p.branch_quota >= (branches ?? 1)) ?? bySize.at(-1))?.key;
}

/** A draft as the form shows it: the link name and plan are suggested until someone on the team has chosen them. */
export const fillDraft = <T extends { name: string; slug: string | null; planKey: string | null; branchCount: number | null }>(
  d: T,
  plans: readonly OfferedPlan[],
) => ({ ...d, slug: d.slug ?? slugFrom(d.name), planKey: planFor(d.planKey, d.branchCount, plans) });
