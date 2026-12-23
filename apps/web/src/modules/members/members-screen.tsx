"use client";
import { isEveryone, segmentQuery } from "@rm/platform/segment";
import { Button, EmptyState, ErrorNotice, LinkButton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { num } from "@/lib/format";
import { EVERYONE, useMemberSearch } from "./hooks/use-member-search";
import { PAGE_SIZE } from "./constants";
import type { CustomerPage } from "./schema";
import { CustomerList } from "./ui/customer-list";
import { MemberFilters } from "./ui/member-filters";

/** The shop's customers with search and filters. `canManage` also shows birthdays, gender and email. */
export function MembersScreen({ tenantId, initial, tiers, canManage, canSend }: { tenantId: string; tiers: ReadonlyArray<{ id: string; name: string }>; initial: CustomerPage; canManage: boolean; canSend: boolean }) {
  const { query, filter, page, loading, error, retry } = useMemberSearch(tenantId, initial);
  // Only what a message can be aimed by: a name search is not a group.
  const group = { birthMonth: query.birthMonth ?? undefined, gender: query.gender ?? undefined, tier: query.tier ?? undefined };
  const pages = Math.max(1, Math.ceil(page.total / PAGE_SIZE));

  if (initial.total === 0) return <CustomerList customers={[]} />;
  return (
    <section className="space-y-4" aria-label="รายชื่อลูกค้า">
      <MemberFilters query={query} tiers={tiers} onChange={filter} withProfile={canManage} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-600" role="status">{loading ? "กำลังค้นหา…" : `พบ ${num(page.total)} คน`}</p>
        {canSend && !isEveryone(group) && (
          <LinkButton size="sm" variant="secondary" href={`/t/${tenantId}/promotions?tab=posts&${segmentQuery(group)}`}>ส่งข่าวถึงคนกลุ่มนี้</LinkButton>
        )}
      </div>
      {error && <ErrorNotice message={error} onRetry={retry} />}
      <div className={cn(loading && "opacity-60")} aria-busy={loading}>
        {page.rows.length === 0 && !loading ? (
          <EmptyState icon="users" title="ไม่พบลูกค้าที่ตรงกับตัวกรอง" action={<Button variant="secondary" onClick={() => filter(EVERYONE)}>ล้างตัวกรอง</Button>} />
        ) : <CustomerList customers={page.rows} canAdjust={canManage} />}
      </div>
      {pages > 1 && (
        <nav aria-label="หน้า" className="flex items-center justify-between gap-3">
          <Button variant="secondary" disabled={loading || query.page <= 1} onClick={() => filter({ page: query.page - 1 })}>ก่อนหน้า</Button>
          <span className="text-sm tabular-nums text-stone-600">หน้า {num(query.page)} จาก {num(pages)}</span>
          <Button variant="secondary" disabled={loading || query.page >= pages} onClick={() => filter({ page: query.page + 1 })}>ถัดไป</Button>
        </nav>
      )}
    </section>
  );
}
