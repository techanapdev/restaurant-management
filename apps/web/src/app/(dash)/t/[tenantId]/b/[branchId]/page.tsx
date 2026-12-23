import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { can, workScreen } from "@rm/platform/rbac";
import { BarList, ColumnChart, SegmentedBar } from "@/components/charts";
import { Icon, LinkButton, PageHeader, Panel, Skeleton, Stat, StatRow } from "@/components/ui";
import { getAccess, requirePermission } from "@/lib/dal";
import { num, thb, time } from "@/lib/format";
import { branchName, branchToday } from "@/modules/dashboards/server/queries";
import { PAYMENT_LABEL, change } from "@/modules/dashboards/ui/format";

type Params = PageProps<"/t/[tenantId]/b/[branchId]">["params"];

export default function BranchPage({ params }: PageProps<"/t/[tenantId]/b/[branchId]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Branch params={params} />
    </Suspense>
  );
}

async function Branch({ params }: { params: Params }) {
  const { tenantId, branchId } = await params;
  // Every role at a branch has branch.read; anyone else (another branch's staff, a mismatched URL) gets a 404.
  await requirePermission("branch.read", { tenantId, branchId });
  // Sales are for managers and up; everyone else goes on to the screen they work on.
  const { scopes } = await getAccess();
  if (!can(scopes, "report.read", { tenantId, branchId })) {
    const screen = workScreen(scopes, { tenantId, branchId });
    if (!screen) notFound();
    redirect(`/t/${tenantId}/b/${branchId}/${screen}`);
  }
  const [name, d] = await Promise.all([branchName(branchId), branchToday(branchId)]);
  if (!name || !d) notFound();
  const base = `/t/${tenantId}/b/${branchId}`;
  // Opening hours, widened to any hour that actually had sales.
  const sold = d.hourly.filter((h) => Number(h.sales) > 0).map((h) => h.hour);
  const from = Math.min(10, ...sold), to = Math.max(22, ...sold);
  const hourly = d.hourly.filter((h) => h.hour >= from && h.hour <= to).map((h) => ({
    label: String(h.hour),
    title: `${String(h.hour).padStart(2, "0")}:00–${String(h.hour).padStart(2, "0")}:59`,
    value: Number(h.sales),
  }));
  const peak = hourly.reduce((best, h, i) => (h.value > (hourly[best]?.value ?? 0) ? i : best), -1);
  const vsYesterday = change(Number(d.sales), Number(d.sales_same_time_yesterday));

  return (
    <div className="space-y-6">
      <PageHeader
        title={name}
        description={`วันนี้ ตั้งแต่ ${time(d.since)} น.`}
        actions={
          <>
            <LinkButton href={`${base}/floor`}><Icon name="grid" size={16} />ผังโต๊ะ</LinkButton>
            <LinkButton href={`${base}/kitchen`}><Icon name="utensils" size={16} />จอครัว</LinkButton>
            <LinkButton href={`${base}/pos`} variant="primary"><Icon name="receipt" size={16} />เปิด POS</LinkButton>
          </>
        }
      />

      <StatRow>
        <Stat label="ยอดขายวันนี้" value={thb(d.sales)} hint={`${num(d.bills_paid)} บิลที่ชำระแล้ว`}
          delta={vsYesterday === null ? null : { value: vsYesterday, label: "จากเวลาเดียวกันเมื่อวาน" }} />
        <Stat label="โต๊ะที่เปิดอยู่" value={num(d.open_sessions)} hint={`ลูกค้า ${num(d.guests_seated)} คน`} />
        <Stat label="รายการค้างในครัว" value={num(d.kitchen_backlog)} hint={`พร้อมเสิร์ฟ ${num(d.ready_to_serve)}`}
          tone={d.kitchen_backlog > 10 ? "warn" : "default"} />
        <Stat label="การจ่ายรอยืนยัน" value={num(d.pending_payments)} hint={`บิลเปิดอยู่ ${num(d.bills_open)}`}
          tone={d.pending_payments > 0 ? "warn" : "default"} />
      </StatRow>

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Panel title="ยอดขายรายชั่วโมง"
          description={peak >= 0 && hourly[peak] ? `ขายดีสุดช่วง ${hourly[peak].title} น.` : "ยังไม่มีบิลที่ชำระวันนี้"}>
          <ColumnChart data={hourly} unit="thb" label="ยอดขายรายชั่วโมงวันนี้" highlight={peak >= 0 ? peak : undefined} />
        </Panel>
        <Panel title="ช่องทางชำระเงิน" description="วันนี้">
          <SegmentedBar
            label="สัดส่วนช่องทางชำระเงินวันนี้"
            format={(n) => thb(Math.round(n))}
            parts={d.payment_mix.map((p) => ({ key: p.method, label: PAYMENT_LABEL[p.method], value: Number(p.amount) }))}
          />
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="เมนูขายดีวันนี้">
          <BarList
            format={(n) => `${num(n)} ที่`}
            emptyText="ยังไม่มีออร์เดอร์วันนี้"
            items={d.top_items.map((i) => ({ key: i.name, label: i.name, detail: thb(Math.round(Number(i.sales))), value: i.qty }))}
          />
        </Panel>
        <Panel title="สาขา">
          <dl className="divide-y divide-stone-100 text-sm">
            {[
              ["พนักงานที่ผูกกับสาขา", num(d.staff_assigned)],
              ["รายการที่ยกเลิกวันนี้", num(d.voided_items)],
              ["สต็อกใกล้หมด", null],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between py-2.5">
                <dt className="text-stone-500">{k}</dt>
                <dd className={v === null ? "text-xs text-stone-400" : "font-medium tabular-nums"}>{v ?? "เร็ว ๆ นี้"}</dd>
              </div>
            ))}
          </dl>
          <Link href={`/t/${tenantId}/b/${branchId}/day-close`}
            className="mt-2 flex items-center justify-between rounded-lg border border-stone-200 px-3 py-2.5 text-sm hover:bg-stone-50">
            <span className="font-medium text-stone-800">ปิดรอบรายวันและเงินในลิ้นชัก</span>
            <Icon name="chevron-right" size={16} className="text-stone-400" />
          </Link>
        </Panel>
      </div>
    </div>
  );
}
