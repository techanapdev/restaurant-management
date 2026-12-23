/** What the "open a shop" form starts with when it comes from a request. */
export interface ShopDraft {
  name: string;
  slug: string;
  planKey?: string;
  ownerEmail: string;
}

/** "Baan Suan Café" → "baan-suan-cafe"; empty when the name has too few Latin letters to use (most Thai names). */
export function slugFrom(name: string): string {
  const s = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
  return s.length >= 3 ? s : "";
}

/** The plan they asked for, or the smallest that holds all their branches (the largest when none does). */
export function planFor(asked: string | null, branches: number | null, plans: ReadonlyArray<{ key: string; branch_quota: number }>): string | undefined {
  if (asked && plans.some((p) => p.key === asked)) return asked;
  const bySize = [...plans].sort((a, b) => a.branch_quota - b.branch_quota);
  return (bySize.find((p) => p.branch_quota >= (branches ?? 1)) ?? bySize.at(-1))?.key;
}

export const draftFrom = (
  r: { shopName: string; email: string | null; planKey: string | null; branchCount: number | null },
  plans: ReadonlyArray<{ key: string; branch_quota: number }>,
): ShopDraft => ({ name: r.shopName.slice(0, 80), slug: slugFrom(r.shopName), planKey: planFor(r.planKey, r.branchCount, plans), ownerEmail: r.email ?? "" });
