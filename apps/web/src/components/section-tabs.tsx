"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/cn";

export interface SectionTab {
  href: string;
  label: string;
  /** Match only this exact path (overview pages), not its sub-pages. */
  exact?: boolean;
}

export interface SectionGroup {
  /** Heading in the side menu; the first group has none. */
  title?: string;
  tabs: SectionTab[];
}

export interface SectionNavData {
  /** Brand-wide pages, when the user has a brand-wide role. */
  brand: SectionGroup[] | null;
  branches: Array<{ id: string; name: string; groups: SectionGroup[] }>;
}

/** The shop's menu, or the current branch's: a grouped side menu on wide screens, a scrolling row below that. */
export function SectionTabs({ tenantId, data }: { tenantId: string; data: SectionNavData }) {
  const path = usePathname();
  const branchId = path.match(new RegExp(`^/t/${tenantId}/b/([^/]+)`))?.[1];
  // Staff pages are shop-level URLs. People without shop-wide pages keep the menu of the branch
  // they came from (their first branch after opening the page directly).
  const [lastBranchId, setLastBranchId] = useState(branchId);
  if (branchId && branchId !== lastBranchId) setLastBranchId(branchId);
  const wanted = branchId ?? (data.brand ? undefined : lastBranchId ?? data.branches[0]?.id);
  const branch = wanted ? (data.branches.find((b) => b.id === wanted) ?? (data.brand ? undefined : data.branches[0])) : undefined;
  const groups = (branch?.groups ?? data.brand)?.filter((g) => g.tabs.length > 0);
  if (!groups?.length) return null;

  // The longest matching href wins, so /menu does not light up on /menu/items.
  const active = groups.flatMap((g) => g.tabs)
    .filter((t) => (t.exact ? path === t.href : path === t.href || path.startsWith(`${t.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0];

  return (
    <nav aria-label={branch ? `เมนูสาขา ${branch.name}` : "เมนูร้าน"}
      className="border-b border-stone-200 bg-white lg:sticky lg:top-14 lg:h-[calc(100dvh-3.5rem)] lg:w-56 lg:shrink-0 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:py-5 lg:pointer-coarse:top-16 lg:pointer-coarse:h-[calc(100dvh-4rem)]">
      <div className="flex overflow-x-auto px-2 [scrollbar-width:none] sm:px-4 lg:block lg:space-y-5 lg:overflow-visible lg:px-3">
        {groups.map((g, i) => (
          <div key={g.title ?? i} className="flex shrink-0 lg:block">
            {g.title && <p className="hidden px-3 pb-1 text-xs text-stone-500 lg:block">{g.title}</p>}
            {g.tabs.map((t) => {
              const on = t === active;
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "flex shrink-0 items-center border-b-2 px-3 py-3 text-sm transition-colors lg:rounded-md lg:border-b-0 lg:py-2 lg:pointer-coarse:py-3",
                    on ? "border-brand-700 font-semibold text-stone-900 lg:bg-brand-50 lg:text-brand-800"
                      : "border-transparent text-stone-600 hover:text-stone-900 lg:hover:bg-stone-100",
                  )}
                >
                  {t.label}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}
