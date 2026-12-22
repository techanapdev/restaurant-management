import { Suspense } from "react";
import { notFound } from "next/navigation";
import { SegmentedBar } from "@/components/charts";
import { Badge, PageHeader, Panel, Skeleton, Stat } from "@/components/ui";
import { getAccess } from "@/lib/dal";
import { num } from "@/lib/format";
import { platformOverview } from "@/modules/dashboards/server/queries";

const STATUS_TH: Record<string, string> = { trial: "ทดลอง", active: "ใช้งาน", suspended: "ระงับ", closed: "ปิด" };
const STATUS_TONE: Record<string, "success" | "info" | "warn" | "neutral"> = { active: "success", trial: "info", suspended: "warn", closed: "neutral" };
const byCount = (m: Record<string, number>, label: (k: string) => string) =>
  Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: label(k), value: v }));

export default function AdminPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <PageHeader title="ภาพรวมแพลตฟอร์ม" description="ร้านค้า สาขา และการใช้งานทั้งระบบ" />
      <Suspense fallback={<Skeleton />}>
        <Overview />
      </Suspense>
    </div>
 );
}

async function Overview() {
  const { platformRole } = await getAccess();
  if (platformRole !== "admin") notFound();
  const o = await platformOverview();
  const total = Object.values(o.tenants_by_status).reduce((a, b) => a + b, 0);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="ร้านทั้งหมด" value={num(total)} hint={`ใหม่ 30 วัน: ${num(o.new_tenants_30d)}`} />
        <Stat label="สาขาที่เปิดอยู่" value={num(o.branches_active)} />
        <Stat label="ออร์เดอร์ 24 ชม." value={num(o.orders_24h)} />
        <Stat label="สิทธิ์ซัพพอร์ตที่ยังใช้ได้" value={num(o.active_support_grants)}
          hint={`ร้านที่พาร์ตเนอร์ดูแล: ${num(o.partner_managed)}`} />
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <Panel title="ร้านตามสถานะ">
          <SegmentedBar label="ร้านตามสถานะ" format={(n) => `${num(n)} ร้าน`} parts={byCount(o.tenants_by_status, (k) => STATUS_TH[k] ?? k)} />
        </Panel>
        <Panel title="ร้านตามแพ็กเกจ">
          <SegmentedBar label="ร้านตามแพ็กเกจ" format={(n) => `${num(n)} ร้าน`} parts={byCount(o.tenants_by_plan, (k) => k.charAt(0).toUpperCase() + k.slice(1))} />
        </Panel>
      </div>
      <Panel title="ร้านค้า" description={`${num(o.tenants.length)} ร้าน`}>
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y border-stone-100 bg-stone-50/70 text-left text-xs text-stone-500">
              <tr>
                <th className="py-2.5 pl-5 pr-4 font-medium">ร้าน</th>
                <th className="py-3 pr-4 font-medium">สถานะ</th>
                <th className="py-3 pr-4 font-medium">แพ็กเกจ</th>
                <th className="py-3 pr-4 font-medium">ดูแลโดย</th>
                <th className="py-3 pr-4 text-right font-medium">สาขา</th>
                <th className="py-3 pr-4 text-right font-medium">ออร์เดอร์ 7 วัน</th>
                <th className="py-2.5 pr-5 font-medium">เจ้าของ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {o.tenants.map((t) => (
                <tr key={t.id} className="hover:bg-stone-50/70">
                  <td className="py-3 pl-5 pr-4"><span className="font-medium text-stone-900">{t.name}</span> <span className="text-stone-400">/{t.slug}</span></td>
                  <td className="py-3 pr-4"><Badge tone={STATUS_TONE[t.status] ?? "neutral"}>{STATUS_TH[t.status] ?? t.status}</Badge></td>
                  <td className="py-3 pr-4 capitalize">{t.plan}</td>
                  <td className="py-3 pr-4">{t.managed_by === "partner" ? "พาร์ตเนอร์" : "เรา"}</td>
                  <td className="py-3 pr-4 text-right tabular-nums">{num(t.branches)}</td>
                  <td className="py-3 pr-4 text-right tabular-nums">{num(t.orders_7d)}</td>
                  <td className="py-3 pr-5">{t.has_owner ? <Badge tone="success" dot>มีเจ้าของ</Badge> : <Badge tone="warn" dot>รอตอบรับคำเชิญ</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
