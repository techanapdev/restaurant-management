import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Panel, Skeleton, Stat } from "@/components/stat";
import { num, thb } from "@/modules/dashboards/format";
import { branchName, branchToday } from "@/modules/dashboards/queries";
import { TopItems } from "@/modules/dashboards/top-items";

type Params = PageProps<"/t/[tenantId]/b/[branchId]">["params"];

export default function BranchPage({ params }: PageProps<"/t/[tenantId]/b/[branchId]">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Branch params={params} />
    </Suspense>
  );
}

async function Branch({ params }: { params: Params }) {
  const { branchId } = await params;
  const [name, d] = await Promise.all([branchName(branchId), branchToday(branchId)]);
  if (!name || !d) notFound();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{name}</h1>
        <p className="text-sm text-stone-500">วันนี้ ตั้งแต่ {new Date(d.since).toLocaleString("th-TH")}</p>
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="ยอดขายวันนี้" value={thb(d.sales)} hint={`${num(d.bills_paid)} บิล`} />
        <Stat label="โต๊ะที่เปิดอยู่" value={num(d.open_sessions)} hint={`ลูกค้า ${num(d.guests_seated)} คน`} />
        <Stat label="ออร์เดอร์ค้างในครัว" value={num(d.kitchen_backlog)} hint={`พร้อมเสิร์ฟ ${num(d.ready_to_serve)}`}
          tone={d.kitchen_backlog > 10 ? "warn" : "default"} />
        <Stat label="การจ่ายรอยืนยัน" value={num(d.pending_payments)} hint={`บิลเปิดอยู่ ${num(d.bills_open)}`}
          tone={d.pending_payments > 0 ? "warn" : "default"} />
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <Panel title="เมนูขายดีวันนี้">
          <TopItems items={d.top_items} />
        </Panel>
        <Panel title="สาขา">
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-stone-500">พนักงานที่ผูกกับสาขา</dt><dd className="tabular-nums">{num(d.staff_assigned)}</dd>
            <dt className="text-stone-500">รายการที่ยกเลิกวันนี้</dt><dd className="tabular-nums">{num(d.voided_items)}</dd>
            <dt className="text-stone-500">ปิดรอบรายวัน</dt><dd className="text-stone-400">เร็ว ๆ นี้</dd>
            <dt className="text-stone-500">สต็อกใกล้หมด</dt><dd className="text-stone-400">เร็ว ๆ นี้</dd>
          </dl>
        </Panel>
      </div>
    </div>
  );
}
