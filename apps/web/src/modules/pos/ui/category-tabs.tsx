import { Tabs } from "@/components/ui";

export interface CategoryTabsProps {
  categories: Array<{ id: string; name: string }>;
  /** null = all */
  selected: string | null;
  onSelect: (id: string | null) => void;
}

export function CategoryTabs({ categories, selected, onSelect }: CategoryTabsProps) {
  return (
    <div data-tour="pos-categories">
      <Tabs<string | null>
        label="หมวดเมนู"
        options={[{ value: null, label: "ทั้งหมด" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
        value={selected}
        onChange={onSelect}
      />
    </div>
  );
}
