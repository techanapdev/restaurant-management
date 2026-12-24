import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SegmentedBar } from "@/components/charts";
import { Badge, EmptyState, LinkButton, PageHeader, Panel, Stat, StatRow } from "@/components/ui";
import { getAccess } from "@/lib/dal";
import { num } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { contactChannels } from "@/modules/contact/server/contact-service";
import { ContactForm } from "@/modules/contact/ui/contact-form";
import { platformAttention, platformOverview, type PlatformAttention, type PlatformOverview } from "@/modules/dashboards/server/queries";
import { LoadFailed } from "@/modules/dashboards/ui/load-failed";
import {
  AdminSkeleton, DeviceHealth, LiveSupport, OpenImports, PartnerSales, PlatformSales, QuietShops, SetupPipeline,
} from "@/modules/dashboards/ui/platform-attention";

const STATUS_TH: Record<string, string> = { trial: "ทดลอง", active: "ใช้งาน", suspended: "ระงับ", closed: "ปิด" };
const STATUS_TONE: Record<string, "success" | "info" | "warn" | "neutral"> = { active: "success", trial: "info", suspended: "warn", closed: "neutral" };
const byCount = (m: Record<string, number>, label: (k: string) => string) =>
  Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: label(k), value: v }));

export default function AdminPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <PageHeader
        title="ภาพรวมแพลตฟอร์ม"
        description="ร้านที่ต้องดูแล ยอดขาย และการใช้งานทั้งระบบ"
        actions={<><LinkButton href="/admin/plans" size="sm">แพ็กเกจ</LinkButton><LinkButton href="/admin/partners" size="sm">พาร์ตเนอร์</LinkButton><LinkButton href="/admin/finance" size="sm">การเงิน</LinkButton><LinkButton href="/admin/status" size="sm">ประกาศสถานะ</LinkButton><LinkButton href="/requests" size="sm">คำขอจากร้าน</LinkButton></>}
      />
      <Suspense fallback={<AdminSkeleton />}>
        <Overview />
      </Suspense>
    </div>
  );
}

const settled = <T,>(r: PromiseSettledResult<T>, what: string) => {
  if (r.status === "fulfilled") return r.value;
  console.error(`admin dashboard: ${what} failed`, r.reason);
  return null;
};

async function Overview() {
  const { platformRole } = await getAccess();
  if (platformRole !== "admin") notFound();
  // Separate reads; if one fails the others still shows, with a retry where the missing part would be.
  const [oR, aR, cR] = await Promise.allSettled([platformOverview(), platformAttention(), createClient().then(contactChannels)]);
  const o = settled(oR, "platform_overview");
  const a = settled(aR, "platform_attention");
  const channels = settled(cR, "contact_channels");
  const total = o ? Object.values(o.tenants_by_status).reduce((x, y) => x + y, 0) : 0;
  return (
    <div className="space-y-6">
      {a ? <Attention a={a} o={o} total={total} /> : <LoadFailed what="รายการที่ต้องดูแล" />}
      {o ? <Counts o={o} total={total} /> : <LoadFailed what="ข้อมูลร้านทั้งหมด" />}
      {channels ? <ContactForm partnerId={null} title="ช่องทางติดต่อทีมเรา" channels={channels.find((c) => c.partnerId === null)} />
        : <LoadFailed what="ช่องทางติดต่อ" />}
    </div>
  );
}

function Attention({ a, o, total }: { a: PlatformAttention; o: PlatformOverview | null; total: number }) {
  const now = Date.parse(a.now);
  return (
    <>
      {/* What needs us first; the counts that are fine stay calm. */}
      <StatRow>
        <Stat label="ร้านที่ยังไม่เปิด" value={num(a.setup.length)} tone={a.setup.length ? "warn" : "default"}
          hint={o ? `จากทั้งหมด ${num(total)} ร้าน · ใหม่ 30 วัน ${num(o.new_tenants_30d)}` : undefined} />
        <Stat label="สาขาที่เครื่องมีปัญหา" value={num(a.devices.length)} tone={a.devices.length ? "warn" : "default"}
          hint={o ? `สาขาที่เปิดอยู่ ${num(o.branches_active)}` : undefined} />
        <Stat label="ร้านที่เงียบลง" value={num(a.quiet.length)} tone={a.quiet.length ? "warn" : "default"}
          hint={o ? `ออร์เดอร์ 24 ชม. ${num(o.orders_24h)}` : undefined} />
        <Stat label="สิทธิ์ทีมเซตอัปที่ใช้อยู่" value={num(a.support.length)}
          hint={o ? `ร้านที่พาร์ตเนอร์ดูแล ${num(o.partner_managed)}` : undefined} />
      </StatRow>
      <div className="grid gap-6 xl:grid-cols-2">
        <SetupPipeline rows={a.setup} now={now} />
        <DeviceHealth rows={a.devices} now={now} />
      </div>
      <PlatformSales a={a} />
      <div className="grid gap-6 xl:grid-cols-2">
        <QuietShops rows={a.quiet} />
        <OpenImports rows={a.imports} />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2"><LiveSupport rows={a.support} now={now} /></div>
        <PartnerSales rows={a.partners} />
      </div>
    </>
  );
}

function Counts({ o, total }: { o: PlatformOverview; total: number }) {
  if (total === 0) {
    return <EmptyState icon="store" title="ยังไม่มีร้านในระบบ">ร้านที่สร้างจากหน้าร้านที่เซตอัปจะขึ้นที่นี่</EmptyState>;
  }
  return (
    <>
      <div className="grid gap-6 md:grid-cols-2">
        <Panel title="ร้านตามสถานะ">
          <SegmentedBar label="ร้านตามสถานะ" format={(n) => `${num(n)} ร้าน`} parts={byCount(o.tenants_by_status, (k) => STATUS_TH[k] ?? k)} />
        </Panel>
        <Panel title="ร้านตามแพ็กเกจ">
          <SegmentedBar label="ร้านตามแพ็กเกจ" format={(n) => `${num(n)} ร้าน`} parts={byCount(o.tenants_by_plan, (k) => k)} />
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
                <th className="py-3 pr-4 font-medium">ที่มา</th>
                <th className="py-3 pr-4 font-medium">เก็บเงินโดย</th>
                <th className="py-3 pr-4 text-right font-medium">สาขา</th>
                <th className="py-3 pr-4 text-right font-medium">ออร์เดอร์ 7 วัน</th>
                <th className="py-2.5 pr-5 font-medium">เจ้าของ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {o.tenants.map((t) => (
                <tr key={t.id} className="hover:bg-stone-50/70">
                  <td className="py-3 pl-5 pr-4"><Link href={`/admin/shops/${t.id}`} className="inline-flex min-h-11 items-center font-medium text-stone-900 underline decoration-stone-300 underline-offset-4 hover:decoration-stone-900">{t.name}</Link> <span className="text-stone-400">/{t.slug}</span></td>
                  <td className="py-3 pr-4"><Badge tone={STATUS_TONE[t.status] ?? "neutral"}>{STATUS_TH[t.status] ?? t.status}</Badge></td>
                  <td className="py-3 pr-4">{t.plan}</td>
                  <td className="py-3 pr-4">{t.self_signup ? "สมัครเอง" : t.via_partner ? "ผ่านพาร์ตเนอร์" : "ทีมเราเปิดให้"}</td>
                  <td className="py-3 pr-4">{t.managed_by === "partner" ? "พาร์ตเนอร์" : "เรา"}</td>
                  <td className="py-3 pr-4 text-right tabular-nums">{num(t.branches)} / {num(t.limit)}</td>
                  <td className="py-3 pr-4 text-right tabular-nums">{num(t.orders_7d)}</td>
                  <td className="py-3 pr-5">{t.has_owner ? <Badge tone="success" dot>มีเจ้าของ</Badge> : <Badge tone="warn" dot>รอตอบรับคำเชิญ</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
