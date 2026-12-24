"use client";
import Link from "next/link";
import { EmptyState, ErrorNotice, LinkButton, Panel, Skeleton } from "@/components/ui";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useOnline } from "@/hooks/use-online";
import { minutesSince } from "@/lib/format";
import { useOrderQueue } from "@/modules/pos/hooks/use-order-queue";
import { fetchConnection, fetchStatus } from "./api-client";
import { BRIDGE_ONLINE_MS, PARTS, SCREEN_ONLINE_MS } from "./constants";
import { useThisDevice } from "./hooks/use-this-device";
import { CheckRow } from "./ui/check-row";
import { NoticeList } from "./ui/notice-list";

const SCREEN = { pos: "POS", floor: "ผังโต๊ะ", kitchen: "จอครัว" } as const;

function ago(iso: string | null, now: number) {
  if (!iso) return "ยังไม่เคยเชื่อมต่อ";
  const m = minutesSince(iso, now);
  return m < 1 ? "เมื่อครู่" : m < 60 ? `${m} นาทีก่อน` : `${Math.floor(m / 60)} ชม.ก่อน`;
}

/** For the manager: is the shop connected, screen by screen, and what to do about what is not. */
export function BranchStatusScreen({ tenantId, branchId }: { tenantId: string; branchId: string }) {
  const { data, error, reload } = useLiveQuery(`connection:${branchId}`, (s) => fetchConnection(branchId, s), null, 15_000);
  const { data: system } = useLiveQuery("system-status", fetchStatus, null, 60_000);
  const online = useOnline();
  const device = useThisDevice(tenantId, branchId);
  const { pending, rejected } = useOrderQueue();
  const base = `/t/${tenantId}/b/${branchId}`;
  const now = data ? Date.parse(data.now) : 0;
  const down = (system?.parts ?? []).filter((p) => !p.ok);
  const notices = (system?.notices ?? []).filter((n) => !n.resolvedAt);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {notices.length > 0 && <Panel title="ประกาศจากระบบ" className="lg:col-span-2"><NoticeList notices={notices} /></Panel>}
      <Panel title="เครื่องนี้">
        <ul className="divide-y divide-stone-200">
          <CheckRow label="เชื่อมต่อกับระบบ" ok={online} good="ต่ออยู่" bad="เน็ตหลุด"
            note={online ? undefined : "ตรวจเราเตอร์ของร้าน ระหว่างนี้รับออร์เดอร์และเงินสดต่อได้"} />
          <CheckRow label="ระบบกลาง" ok={system ? down.length === 0 : null}
            note={down.length > 0 ? `มีปัญหา: ${down.map((p) => PARTS[p.key].label).join(", ")}` : <Link href="/status" className="inline-flex min-h-11 items-center underline underline-offset-2">ดูแต่ละส่วน</Link>} />
          <CheckRow label="เปิด POS ได้ตอนไม่มีเน็ต" ok={device ? device.posKept : null} good="พร้อม" bad="ยังไม่พร้อม"
            note={device && !device.posKept ? "เปิดหน้า POS บนเครื่องนี้หนึ่งครั้งตอนมีเน็ต" : undefined} />
          <CheckRow label="ออร์เดอร์ค้างในเครื่อง" ok={pending + rejected === 0} good="ไม่มี" bad={`${pending + rejected} ออร์เดอร์`}
            note={rejected > 0 ? "มีออร์เดอร์ที่ระบบไม่รับ แก้ได้ที่หน้า POS" : pending > 0 ? "ส่งให้เองเมื่อเน็ตกลับมา" : undefined} />
        </ul>
      </Panel>
      {!data ? (error ? <ErrorNotice message={error} onRetry={reload} /> : <Skeleton className="h-64" />) : (
        <>
          <Panel title="การพิมพ์" action={<LinkButton href={`${base}/printers`} size="sm" variant="secondary">ตั้งค่าเครื่องพิมพ์</LinkButton>}>
            <ul className="divide-y divide-stone-200">
              {data.bridges.map((b) => {
                const ok = !!b.lastSeenAt && now - Date.parse(b.lastSeenAt) < BRIDGE_ONLINE_MS;
                return <CheckRow key={b.id} label={`ตัวเชื่อม ${b.name}`} ok={ok} good="ต่ออยู่" bad="ไม่ตอบ"
                  note={ok ? undefined : `ติดต่อล่าสุด ${ago(b.lastSeenAt, now)} ตรวจว่าคอมที่รันตัวเชื่อมเปิดอยู่`} />;
              })}
              {data.bridges.length === 0 && <li className="pb-3 text-sm text-stone-600">ไม่ได้ใช้ตัวเชื่อมเครื่องพิมพ์ ใบครัวพิมพ์จากเครื่อง POS</li>}
              <CheckRow label="ใบที่ยังไม่ออก" ok={data.printsWaiting + data.printsFailed === 0} good="ไม่มี" bad={`${data.printsWaiting + data.printsFailed} ใบ`}
                note={data.printsFailed > 0 ? `พิมพ์ไม่สำเร็จ ${data.printsFailed} ใบใน 24 ชม.` : undefined} />
              {data.offlineOrders > 0 && <li className="pt-3 text-sm text-stone-600">24 ชม.นี้มี {data.offlineOrders} ออร์เดอร์ที่ POS ส่งให้ครัวเองตอนเน็ตหลุด</li>}
            </ul>
          </Panel>
          <Panel title="หน้าจอที่ใช้ใน 24 ชม." description="หน้าจอที่ปิดไปแล้วจะขึ้นว่าไม่ได้เปิด ไม่ใช่ความผิดปกติ" className="lg:col-span-2">
            {data.screens.length === 0 ? <EmptyState icon="grid" title="ยังไม่มีหน้าจอที่เปิดวันนี้">เปิด POS ผังโต๊ะ หรือจอครัว แล้วจะขึ้นที่นี่</EmptyState> : (
              <ul className="divide-y divide-stone-200">
                {data.screens.map((s) => {
                  const ok = now - Date.parse(s.lastSeenAt) < SCREEN_ONLINE_MS;
                  return (
                    <li key={`${s.screen}:${s.deviceId}`} className="flex flex-wrap items-baseline justify-between gap-2 py-3 first:pt-0 last:pb-0">
                      <span><span className="font-medium">{SCREEN[s.screen]}</span> <span className="text-sm text-stone-600">เครื่อง {s.deviceId.slice(-4).toUpperCase()}{s.deviceId === device?.id && " (เครื่องนี้)"}</span></span>
                      <span className={ok ? "text-sm text-brand-800" : "text-sm text-stone-600"}>{ok ? "เปิดและต่ออยู่" : `ไม่ได้เปิด · ล่าสุด ${ago(s.lastSeenAt, now)}`}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
