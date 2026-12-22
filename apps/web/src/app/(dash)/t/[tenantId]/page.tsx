import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel, Skeleton, Stat } from "@/components/ui";
import { can } from "@rm/platform/rbac";
import { getAccess, requirePermission } from "@/lib/dal";
import { num, thb } from "@/lib/format";
import { brandOverview, tenantHeader } from "@/modules/dashboards/server/queries";
import { TopItems } from "@/modules/dashboards/ui/top-items";

export default function OwnerPage({ params }: PageProps<"/t/[tenantId]">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Owner params={params} />
    </Suspense>
  );
}

async function Owner({ params }: { params: PageProps<"/t/[tenantId]">["params"] }) {
  const { tenantId } = await params;
  // Brand dashboard needs a brand-wide role; branch staff use their branch page.
  await requirePermission("report.read", { tenantId });
  const [header, o, { scopes }] = await Promise.all([tenantHeader(tenantId), brandOverview(tenantId, 7), getAccess()]);
  if (!header) notFound();
  const name = header.name;
  const today = o.branches.reduce((s, b) => s + Number(b.sales_today), 0);
  const period = o.branches.reduce((s, b) => s + Number(b.sales_period), 0);
  const maxPeriod = Math.max(1, ...o.branches.map((b) => Number(b.sales_period)));
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{name}</h1>
        <nav className="mt-3 flex gap-2 text-sm">
          <Link href={`/t/${tenantId}/menu`} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-100">รูปเมนู</Link>
          <Link href={`/t/${tenantId}/menu/items`} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-100">เมนูและราคา</Link>
          <Link href={`/t/${tenantId}/menu/buffets`} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-100">บุฟเฟต์</Link>
          <Link href={`/t/${tenantId}/menu/modifiers`} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-100">ตัวเลือกเสริม</Link>
          <Link href={`/t/${tenantId}/discounts`} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-100">ส่วนลดและแต้ม</Link>
          <Link href={`/t/${tenantId}/members`} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-100">ลูกค้า</Link>
          <Link href={`/t/${tenantId}/payout`} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-100">บัญชีรับเงิน</Link>
          {can(scopes, "support.grant", { tenantId }) && (
            <Link href={`/t/${tenantId}/support`} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-100">สิทธิ์ทีมเซตอัป</Link>
          )}
        </nav>
      </div>
      {!header.openedAt && (
        <Link href={`/t/${tenantId}/payout`}
          className="block rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100">
          ร้านยังไม่เปิดใช้งาน ตรวจข้อมูลภาษีและบัญชีรับเงิน แล้วให้เจ้าของร้านกด “เปิดร้าน” →
        </Link>
      )}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="ยอดขายวันนี้ (ทุกสาขา)" value={thb(today)} />
        <Stat label={`ยอดขาย ${o.days} วัน`} value={thb(period)} />
        <Stat label="บิล 7 วัน" value={num(o.branches.reduce((s, b) => s + b.bills_period, 0))} />
        {o.quota && (
          <Stat label="สาขาตามแพ็กเกจ" value={`${o.quota.used} / ${o.quota.limit}`} hint={o.quota.plan}
            tone={o.quota.used >= o.quota.limit ? "warn" : "default"} />
        )}
      </div>
      <div className="grid gap-6 md:grid-cols-[2fr_1fr]">
        <Panel title={`เทียบสาขา (${o.days} วัน)`}>
          <ul className="space-y-3">
            {o.branches.map((b) => (
              <li key={b.id} className="text-sm">
                <div className="flex justify-between">
                  <Link href={`/t/${tenantId}/b/${b.id}`} className="font-medium hover:underline">{b.name}</Link>
                  <span className="tabular-nums">{thb(b.sales_period)}
                    <span className="ml-2 text-stone-400">วันนี้ {thb(b.sales_today)}</span></span>
                </div>
                <div className="mt-1 h-2 rounded bg-stone-100">
                  <div className="h-full rounded bg-amber-600" style={{ width: `${(Number(b.sales_period) / maxPeriod) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="เมนูขายดี 7 วัน">
          <TopItems items={o.top_items} />
        </Panel>
      </div>
    </div>
  );
}
