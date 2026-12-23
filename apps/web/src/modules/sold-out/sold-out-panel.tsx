"use client";
import { useState } from "react";
import { stockList } from "@rm/restaurant";
import { EmptyState, ErrorNotice, Input, Skeleton, Tabs } from "@/components/ui";
import { useStock } from "./hooks/use-stock";
import { StockRows } from "./ui/stock-rows";

/** Mark dishes sold out at this branch and bring them back. Used in the POS and kitchen dialog and on the branch page. */
export function SoldOutPanel({ branchId, onChanged }: { branchId: string; onChanged?: () => void }) {
  const { items, categories, error, reload, set, changing } = useStock(branchId, onChanged);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string | null>(null);

  if (!items) return error ? <ErrorNotice message={error} onRetry={reload} /> : <Skeleton className="h-80" />;
  if (items.length === 0) return <EmptyState icon="utensils" title="สาขานี้ยังไม่มีเมนู" />;
  const shown = stockList(items, { search, categoryId: category });

  return (
    <div className="space-y-3">
      <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="ค้นหาเมนู" placeholder="ค้นหาเมนู" />
      <Tabs<string | null>
        label="หมวดเมนู"
        options={[{ value: null, label: "ทั้งหมด" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
        value={category}
        onChange={setCategory}
      />
      {error && <ErrorNotice message={error} onRetry={reload} />}
      {shown.length === 0
        ? <EmptyState icon="search" title="ไม่พบเมนู">ลองคำอื่น หรือเลือกหมวด “ทั้งหมด”</EmptyState>
        : <StockRows items={shown} changing={changing} onSet={set} />}
    </div>
  );
}
