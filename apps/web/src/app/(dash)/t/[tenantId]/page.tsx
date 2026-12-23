import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AreaChart, BarList, SegmentedBar, Sparkline } from "@/components/charts";
import { Icon, PageHeader, Panel, Skeleton, Stat, StatRow } from "@/components/ui";
import { can } from "@rm/platform/rbac";
import { getAccess, requirePermission } from "@/lib/dal";
import { num, thb } from "@/lib/format";
import { brandOverview, tenantHeader } from "@/modules/dashboards/server/queries";
import { PAYMENT_LABEL, change, longDay, shortDay } from "@/modules/dashboards/ui/format";
import { createClient } from "@/lib/supabase/server";
import { memberOverview } from "@/modules/members/server/members-service";
import { MemberSummary } from "@/modules/members/ui/member-summary";
import { trialStatus } from "@/modules/signup/server/signup-service";
import { TrialBanner } from "@/modules/signup/ui/trial-banner";

export default function OwnerPage({ params }: PageProps<"/t/[tenantId]">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Owner params={params} />
    </Suspense>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-12 w-64" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}</div>
      <Skeleton className="h-80" />
    </div>
  );
}

async function Owner({ params }: { params: PageProps<"/t/[tenantId]">["params"] }) {
  const { tenantId } = await params;
  // Brand dashboard needs a brand-wide role; branch staff use their branch page.
  await requirePermission("report.read", { tenantId });
  const [{ scopes }, db] = await Promise.all([getAccess(), createClient()]);
  const [header, o, trial, members] = await Promise.all([
    tenantHeader(tenantId), brandOverview(tenantId, 7), trialStatus(db, tenantId),
    can(scopes, "member.read", { tenantId }) ? memberOverview(db, tenantId, 7) : null,
  ]);
  if (!header) notFound();

  const today = o.branches.reduce((s, b) => s + Number(b.sales_today), 0);
  const period = o.branches.reduce((s, b) => s + Number(b.sales_period), 0);
  const bills = o.branches.reduce((s, b) => s + b.bills_period, 0);
  const daily = o.daily.map((d, i) => ({
    label: shortDay(d.date),
    // The last day is today and still running.
    title: i === o.daily.length - 1 ? `วันนี้ (ถึงตอนนี้)` : longDay(d.date),
    value: Number(d.sales),
  }));
  const thbRound = (n: number) => thb(Math.round(n));

  return (
    <div className="space-y-6">
      <PageHeader title={header.name} description={`ทุกสาขารวมกัน ${o.days} วันล่าสุด`} />

      {trial && !trial.partnerBilled && <TrialBanner tenantId={tenantId} trial={trial} />}

      {!header.openedAt && (
        <Link href={`/t/${tenantId}/payout`}
          className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100">
          <Icon name="alert" className="text-amber-600" />
          <span className="flex-1">ร้านยังไม่เปิดใช้งาน ตรวจข้อมูลภาษีและบัญชีรับเงิน แล้วให้เจ้าของร้านกด “เปิดร้าน”</span>
          <Icon name="chevron-right" className="text-amber-700" />
        </Link>
      )}

      <StatRow>
        <Stat label="ยอดขายวันนี้" value={thb(today)}>
          <Sparkline values={daily.map((d) => d.value)} label={`แนวโน้มยอดขาย ${o.days} วัน`} />
        </Stat>
        <Stat label={`ยอดขาย ${o.days} วัน`} value={thb(period)}
          delta={(() => { const c = change(period, Number(o.previous_sales)); return c === null ? null : { value: c, label: `จาก ${o.days} วันก่อนหน้า` }; })()} />
        <Stat label="ยอดเฉลี่ยต่อบิล" value={bills ? thbRound(period / bills) : "—"} hint={`${num(bills)} บิลใน ${o.days} วัน`} />
        {o.quota ? (
          <Stat label="สาขาตามแพ็กเกจ" value={`${o.quota.used} / ${o.quota.limit}`} hint={`แพ็กเกจ ${o.quota.plan}`}
            tone={o.quota.used >= o.quota.limit ? "warn" : "default"} />
        ) : (
          <Stat label="สาขาที่เปิดอยู่" value={num(o.branches.filter((b) => b.active).length)} />
        )}
      </StatRow>

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Panel title="ยอดขายรายวัน" description="บิลที่ชำระแล้ว ทุกสาขา">
          <AreaChart data={daily} unit="thb" label={`ยอดขายรายวัน ${o.days} วันล่าสุด`} />
        </Panel>
        <Panel title="ช่องทางชำระเงิน" description={`${o.days} วันล่าสุด`}>
          <SegmentedBar
            label="สัดส่วนช่องทางชำระเงิน"
            format={thbRound}
            parts={o.payment_mix.map((p) => ({ key: p.method, label: PAYMENT_LABEL[p.method], value: Number(p.amount) }))}
          />
        </Panel>
      </div>

      {members && (
        <section className="space-y-3" aria-labelledby="members">
          <div className="flex items-center justify-between gap-3">
            <h2 id="members" className="text-lg font-semibold text-stone-900">สมาชิก</h2>
            <Link href={`/t/${tenantId}/members`} className="inline-flex min-h-11 items-center text-sm font-medium text-brand-700 hover:underline">ดูรายชื่อ</Link>
          </div>
          <MemberSummary overview={members} />
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="เทียบสาขา" description={`ยอดขาย ${o.days} วัน`}>
          <BarList
            format={thbRound}
            emptyText="ยังไม่มีสาขา"
            items={[...o.branches].sort((a, b) => Number(b.sales_period) - Number(a.sales_period)).map((b) => ({
              key: b.id,
              label: <Link href={`/t/${tenantId}/b/${b.id}`} className="font-medium hover:underline">{b.name}</Link>,
              detail: `วันนี้ ${thb(b.sales_today)} · ${num(b.bills_period)} บิล`,
              value: Number(b.sales_period),
            }))}
          />
        </Panel>
        <Panel title="เมนูขายดี" description={`จำนวนที่ขายได้ ${o.days} วัน`}>
          <BarList
            format={(n) => `${num(n)} ที่`}
            emptyText="ยังไม่มีออร์เดอร์"
            items={o.top_items.map((i) => ({ key: i.name, label: i.name, detail: thbRound(Number(i.sales)), value: i.qty }))}
          />
        </Panel>
      </div>
    </div>
  );
}
