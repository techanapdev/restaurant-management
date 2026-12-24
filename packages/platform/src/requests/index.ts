/** "Baan Suan Café" → "baan-suan-cafe"; empty when the name has too few Latin letters to use (most Thai names). */
export function slugFrom(name: string): string {
  const s = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
  return s.length >= 3 ? s : "";
}

export interface OfferedPlan {
  key: string;
  branch_quota: number;
  /** Paid for even with fewer branches. */
  min_branches: number;
  /** Hidden plans (deals) are chosen by a person, never suggested. */
  published: boolean;
}

/**
 * The plan they asked for, or one on sale that suits their branches: made for that many (the highest minimum
 * they reach), then the smallest that holds them all, then the first listed. The largest when none does.
 */
export function planFor(asked: string | null, branches: number | null, plans: readonly OfferedPlan[]): string | undefined {
  if (asked && plans.some((p) => p.key === asked)) return asked;
  const n = branches ?? 1;
  const bySize = plans.filter((p) => p.published).sort((a, b) => a.branch_quota - b.branch_quota);
  const fits = bySize.filter((p) => p.min_branches <= n && n <= p.branch_quota).sort((a, b) => b.min_branches - a.min_branches);
  return (fits[0] ?? bySize.at(-1))?.key;
}

/** A draft as the form shows it: the link name and plan are suggested until someone on the team has chosen them. */
export const fillDraft = <T extends { name: string; slug: string | null; planKey: string | null; branchCount: number | null }>(
  d: T,
  plans: readonly OfferedPlan[],
) => ({ ...d, slug: d.slug ?? slugFrom(d.name), planKey: planFor(d.planKey, d.branchCount, plans) });
