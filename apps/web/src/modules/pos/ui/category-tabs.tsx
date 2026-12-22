import { cn } from "@/lib/cn";

export interface CategoryTabsProps {
  categories: Array<{ id: string; name: string }>;
  /** null = all */
  selected: string | null;
  onSelect: (id: string | null) => void;
}

export function CategoryTabs({ categories, selected, onSelect }: CategoryTabsProps) {
  const tabs = [{ id: null as string | null, name: "ทั้งหมด" }, ...categories];
  return (
    <div role="tablist" aria-label="หมวดเมนู" className="flex gap-2 overflow-x-auto pb-1">
      {tabs.map((t) => (
        <button
          key={t.id ?? "all"}
          role="tab"
          type="button"
          aria-selected={selected === t.id}
          onClick={() => onSelect(t.id)}
          className={cn(
            "shrink-0 rounded-full px-4 py-2 text-sm font-medium",
            selected === t.id ? "bg-stone-900 text-white" : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100",
          )}
        >
          {t.name}
        </button>
      ))}
    </div>
  );
}
