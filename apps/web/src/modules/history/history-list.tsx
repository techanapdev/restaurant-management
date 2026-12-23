"use client";
import { Button, EmptyState, ErrorNotice } from "@/components/ui";
import { useHistory } from "./hooks/use-history";
import type { HistoryFilter, HistoryPage } from "./schema";
import { HistoryEntry } from "./ui/history-entry";

/** The changes, newest first, a page at a time. */
export function HistoryList({ tenantId, filter, first }: { tenantId: string; filter: HistoryFilter; first: HistoryPage }) {
  const { rows, hasMore, loading, error, loadMore } = useHistory(tenantId, filter, first);
  if (rows.length === 0) {
    return <EmptyState icon="clock" title="ไม่มีการแก้ไขในช่วงนี้">ลองเลือกช่วงวันที่ยาวขึ้น หรือเปลี่ยนตัวกรอง</EmptyState>;
  }
  return (
    <section aria-label="รายการแก้ไข" className="space-y-4">
      <ul className="divide-y divide-stone-200 border-y border-stone-200">
        {rows.map((r) => <HistoryEntry key={r.id} row={r} />)}
      </ul>
      {error && <ErrorNotice message={error} onRetry={loadMore} />}
      {hasMore && !error && (
        <div className="text-center"><Button variant="secondary" className="h-11" loading={loading} onClick={loadMore}>ดูเพิ่ม</Button></div>
      )}
    </section>
  );
}
