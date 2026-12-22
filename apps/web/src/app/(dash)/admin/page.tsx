import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Panel, Skeleton, Stat, PageHeader } from "@/components/ui";
import { getAccess } from "@/lib/dal";
import { num } from "@/lib/format";
import { platformOverview } from "@/modules/dashboards/server/queries";

const STATUS_TH: Record<string, string> = { trial: "ทดลอง", active: "ใช้งาน", suspended: "ระงับ", closed: "ปิด" };

export default function AdminPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <PageHeader title="ภาพรวมแพลตฟอร์ม" />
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
      <Panel title="ร้านค้า">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-stone-500">
              <tr>
                <th className="py-2 pr-4 font-normal">ร้าน</th>
                <th className="py-2 pr-4 font-normal">สถานะ</th>
                <th className="py-2 pr-4 font-normal">แพ็กเกจ</th>
                <th className="py-2 pr-4 font-normal">ดูแลโดย</th>
                <th className="py-2 pr-4 text-right font-normal">สาขา</th>
                <th className="py-2 pr-4 text-right font-normal">ออร์เดอร์ 7 วัน</th>
                <th className="py-2 font-normal">เจ้าของ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {o.tenants.map((t) => (
                <tr key={t.id}>
                  <td className="py-2 pr-4">{t.name} <span className="text-stone-400">/{t.slug}</span></td>
                  <td className="py-2 pr-4">{STATUS_TH[t.status] ?? t.status}</td>
                  <td className="py-2 pr-4">{t.plan}</td>
                  <td className="py-2 pr-4">{t.managed_by === "partner" ? "พาร์ตเนอร์" : "เรา"}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{num(t.branches)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{num(t.orders_7d)}</td>
                  <td className="py-2">{t.has_owner ? "✓" : <span className="text-amber-700">รอตอบรับคำเชิญ</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
