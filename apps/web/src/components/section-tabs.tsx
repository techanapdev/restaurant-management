"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

export interface SectionTab {
  href: string;
  label: string;
  /** Match only this exact path (overview tabs), not its sub-pages. */
  exact?: boolean;
}

export interface SectionNavData {
  /** Brand-wide tabs, when the user has a brand-wide role. */
  brand: SectionTab[] | null;
  branches: Array<{ id: string; name: string; tabs: SectionTab[] }>;
}

/** The tab bar under the header: brand sections, or the current branch's sections. */
export function SectionTabs({ tenantId, data }: { tenantId: string; data: SectionNavData }) {
  const path = usePathname();
  const branchId = path.match(new RegExp(`^/t/${tenantId}/b/([^/]+)`))?.[1];
  const branch = branchId ? data.branches.find((b) => b.id === branchId) : undefined;
  const tabs = branch?.tabs ?? data.brand;
  if (!tabs?.length) return null;

  // The longest matching href wins, so /menu does not light up on /menu/items.
  const active = tabs
    .filter((t) => (t.exact ? path === t.href : path === t.href || path.startsWith(`${t.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0];

  return (
    <nav aria-label={branch ? `เมนูสาขา ${branch.name}` : "เมนูร้าน"} className="border-b border-stone-200 bg-white">
      <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6 [scrollbar-width:none]">
        {tabs.map((t) => {
          const on = t === active;
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={on ? "page" : undefined}
              className={cn(
                "relative shrink-0 px-3 py-3 text-sm font-medium transition-colors pointer-coarse:py-3.5",
                on ? "text-stone-900" : "text-stone-500 hover:text-stone-800",
              )}
            >
              {t.label}
              <span aria-hidden className={cn("absolute inset-x-3 -bottom-px h-0.5 rounded-full", on ? "bg-brand-700" : "bg-transparent")} />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
