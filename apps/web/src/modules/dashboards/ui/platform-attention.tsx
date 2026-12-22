import { AreaChart, BarList } from "@/components/charts";
import { Badge, EmptyState, Panel, Skeleton } from "@/components/ui";
import { date, minutesSince, num, thb } from "@/lib/format";
import type { PlatformAttention } from "../server/queries";
import { longDay, shortDay } from "./format";

const thbRound = (n: number) => thb(Math.round(n));

/** "5 นาทีที่แล้ว", "3 ชม.ที่แล้ว", "2 วันที่แล้ว", or "ไม่เคยติดต่อ". */
export function ago(iso: string | null, now = Date.now()) {
  if (!iso) return "ไม่เคยติดต่อ";
  const m = minutesSince(iso, now);
  if (m < 60) return `${m} นาทีที่แล้ว`;
  if (m < 60 * 48) return `${Math.floor(m / 60)} ชม.ที่แล้ว`;
  return `${Math.floor(m / 1440)} วันที่แล้ว`;
}

function Table({ head, children }: { head: Array<{ label: string; right?: boolean }>; children: React.ReactNode }) {
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-y border-stone-100 bg-stone-50/70 text-left text-xs text-stone-500">
          <tr>
            {head.map((h, i) => (
              <th key={h.label} className={`py-2.5 pr-4 font-medium ${i === 0 ? "pl-5" : ""} ${i === head.length - 1 ? "pr-5" : ""} ${h.right ? "text-right" : ""}`}>
                {h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">{children}</tbody>
      </table>
    </div>
  );
}

const Td = ({ children, first, last, right }: { children: React.ReactNode; first?: boolean; last?: boolean; right?: boolean }) => (
  <td className={`py-3 pr-4 align-top ${first ? "pl-5" : ""} ${last ? "pr-5" : ""} ${right ? "text-right tabular-nums" : ""}`}>{children}</td>
);

const AllClear = ({ children }: { children: React.ReactNode }) => (
  <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">{children}</p>
);

/** Paid sales on the platform per day, and the shops that sold most. */
export function PlatformSales({ a }: { a: PlatformAttention }) {
  const total = a.sales_daily.reduce((s, d) => s + Number(d.sales), 0);
  const bills = a.sales_daily.reduce((s, d) => s + d.bills, 0);
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Panel className="lg:col-span-2" title="ยอดขายผ่านระบบ" description={bills ? `30 วัน · ${thbRound(total)} · ${num(bills)} บิล` : "30 วัน"}>
        {bills === 0 ? (
          <EmptyState icon="receipt" title="ยังไม่มีบิลที่จ่ายแล้วใน 30 วัน">ยอดขายจะขึ้นที่นี่เมื่อร้านเริ่มปิดบิล</EmptyState>
        ) : (
          <AreaChart
            label="ยอดขายที่จ่ายแล้วทั้งแพลตฟอร์ม รายวัน 30 วัน"
            data={a.sales_daily.map((d) => ({ label: shortDay(d.date), title: longDay(d.date), value: Number(d.sales) }))}
          />
        )}
      </Panel>
      <Panel title="ร้านที่ขายมากสุด" description="30 วัน">
        <BarList
          format={thbRound}
          emptyText="ยังไม่มียอดขาย"
          items={a.top_shops.map((s) => ({ key: s.id, label: s.name, detail: `${num(s.bills)} บิล`, value: Number(s.sales) }))}
        />
      </Panel>
    </div>
  );
}

/** Shops not open yet, oldest first: what is still missing for each. */
export function SetupPipeline({ rows, now }: { rows: PlatformAttention["setup"]; now: number }) {
  return (
    <Panel title="ร้านที่ยังไม่เปิด" description={rows.length ? `${num(rows.length)} ร้าน เรียงจากรอนานสุด` : undefined}>
      {rows.length === 0 ? <AllClear>ทุกร้านเปิดใช้งานแล้ว</AllClear> : (
        <Table head={[{ label: "ร้าน" }, { label: "รอมา", right: true }, { label: "เจ้าของ" }, { label: "ตั้งค่าแล้ว" }]}>
          {rows.map((t) => {
            const expires = t.invite_expires_at ? Date.parse(t.invite_expires_at) : null;
            const inviteExpired = expires !== null && expires < now;
            const inviteSoon = expires !== null && !inviteExpired && expires - now < 2 * 86_400_000;
            return (
              <tr key={t.id}>
                <Td first><span className="font-medium text-stone-900">{t.name}</span> <span className="text-stone-400">/{t.slug}</span></Td>
                <Td right><span className="whitespace-nowrap">{t.days_waiting === 0 ? "วันนี้" : `${num(t.days_waiting)} วัน`}</span></Td>
                <Td>
                  {t.owner_joined ? <Badge tone="success" dot>เข้าระบบแล้ว</Badge>
                    : inviteExpired ? <Badge tone="danger" dot>คำเชิญหมดอายุ</Badge>
                    : inviteSoon ? <Badge tone="warn" dot>คำเชิญหมดอายุ {date(t.invite_expires_at!)}</Badge>
                    : t.invite_expires_at ? <Badge tone="info" dot>รอตอบรับคำเชิญ</Badge>
                    : <Badge tone="warn" dot>ยังไม่ได้ส่งคำเชิญ</Badge>}
                </Td>
                <Td last>
                  <div className={`whitespace-nowrap ${t.branches ? "text-stone-700" : "text-amber-700"}`}>{t.branches ? `${num(t.branches)} สาขา` : "ยังไม่มีสาขา"}</div>
                  <div className={`whitespace-nowrap text-xs ${t.menu_items ? "text-stone-500" : "text-amber-700"}`}>{t.menu_items ? `${num(t.menu_items)} เมนู` : "ยังไม่มีเมนู"}</div>
                </Td>
              </tr>
            );
          })}
        </Table>
      )}
    </Panel>
  );
}

/** Branches whose devices stopped checking in, or whose prints failed today. */
export function DeviceHealth({ rows, now }: { rows: PlatformAttention["devices"]; now: number }) {
  const bridgeDown = (r: PlatformAttention["devices"][number]) =>
    r.bridges > 0 && (!r.bridge_seen_at || now - Date.parse(r.bridge_seen_at) > 10 * 60_000);
  const posDown = (r: PlatformAttention["devices"][number]) =>
    r.pos_devices > 0 && (!r.pos_seen_at || now - Date.parse(r.pos_seen_at) > 86_400_000);
  return (
    <Panel title="เครื่องที่ขาดการติดต่อ" description="ตัวต่อเครื่องพิมพ์เงียบเกิน 10 นาที · POS เงียบเกิน 24 ชม. · พิมพ์ไม่สำเร็จวันนี้">
      {rows.length === 0 ? <AllClear>ทุกสาขาติดต่อได้ปกติ</AllClear> : (
        <Table head={[{ label: "สาขา" }, { label: "ตัวต่อเครื่องพิมพ์" }, { label: "POS" }, { label: "พิมพ์ไม่สำเร็จ 24 ชม.", right: true }]}>
          {rows.map((r) => (
            <tr key={r.branch_id}>
              <Td first><span className="font-medium text-stone-900">{r.branch_name}</span><div className="text-xs text-stone-500">{r.tenant_name}</div></Td>
              <Td>{r.bridges === 0 ? <span className="text-stone-400">ไม่มี</span>
                : <Badge tone={bridgeDown(r) ? "danger" : "success"} dot>{ago(r.bridge_seen_at, now)}</Badge>}</Td>
              <Td>{r.pos_devices === 0 ? <span className="text-stone-400">ไม่มี</span>
                : <Badge tone={posDown(r) ? "warn" : "success"} dot>{ago(r.pos_seen_at, now)}</Badge>}</Td>
              <Td last right><span className={r.failed_prints_24h ? "font-medium text-red-700" : "text-stone-400"}>{num(r.failed_prints_24h)}</span></Td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

/** Open shops whose orders this week dropped to half of last week or less. */
export function QuietShops({ rows }: { rows: PlatformAttention["quiet"] }) {
  return (
    <Panel title="ร้านที่เงียบลง" description="ออร์เดอร์ 7 วันล่าสุดเหลือครึ่งหนึ่งหรือน้อยกว่าของ 7 วันก่อน">
      {rows.length === 0 ? <AllClear>ไม่มีร้านที่ยอดตกแรง</AllClear> : (
        <Table head={[{ label: "ร้าน" }, { label: "7 วันก่อน", right: true }, { label: "7 วันล่าสุด", right: true }]}>
          {rows.map((r) => (
            <tr key={r.id}>
              <Td first><span className="font-medium text-stone-900">{r.name}</span> <span className="text-stone-400">/{r.slug}</span></Td>
              <Td right>{num(r.prev_7d)}</Td>
              <Td last right><span className="font-medium text-red-700">{num(r.last_7d)}</span></Td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

const SOURCE_TH: Record<string, string> = { "template-v1": "เทมเพลต Excel", loyverse: "Loyverse" };

/** Data imports still open. */
export function OpenImports({ rows }: { rows: PlatformAttention["imports"] }) {
  return (
    <Panel title="การย้ายข้อมูลที่ยังไม่ปิดงาน" description={rows.length ? `${num(rows.length)} งาน` : undefined}>
      {rows.length === 0 ? <AllClear>ไม่มีงานค้าง</AllClear> : (
        <Table head={[{ label: "ร้าน" }, { label: "จาก" }, { label: "เปิดงาน" }, { label: "สถานะ" }]}>
          {rows.map((r) => (
            <tr key={r.id}>
              <Td first><span className="font-medium text-stone-900">{r.tenant_name}</span></Td>
              <Td>{SOURCE_TH[r.source_system] ?? r.source_system}</Td>
              <Td><span className="whitespace-nowrap">{date(r.created_at)}</span></Td>
              <Td last>
                {!r.approved ? <Badge tone="warn" dot>รอเจ้าของอนุมัติ</Badge>
                  : r.entities_applied < r.entities_total ? <Badge tone="info" dot>นำเข้าแล้ว {r.entities_applied}/{r.entities_total}</Badge>
                  : <Badge tone="neutral" dot>นำเข้าครบ รอปิดงาน</Badge>}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

/** Setup-team access live now, and what each grant changed. */
export function LiveSupport({ rows, now }: { rows: PlatformAttention["support"]; now: number }) {
  return (
    <Panel title="สิทธิ์ทีมเซตอัปที่ใช้อยู่" description="ใครเข้าร้านไหน ถึงเมื่อไร และแก้ไปกี่รายการ">
      {rows.length === 0 ? <AllClear>ไม่มีใครถือสิทธิ์เข้าร้านอยู่</AllClear> : (
        <Table head={[{ label: "ร้าน" }, { label: "ผู้ถือสิทธิ์" }, { label: "หมดอายุ" }, { label: "แก้ไข", right: true }]}>
          {rows.map((g) => {
            const soon = Date.parse(g.expires_at) - now < 3 * 86_400_000;
            return (
              <tr key={g.id}>
                <Td first><span className="font-medium text-stone-900">{g.tenant_name}</span><div className="text-xs text-stone-500">{g.reason}</div></Td>
                <Td>{g.staff_name || <span className="text-stone-400">ไม่มีชื่อ</span>}</Td>
                <Td>{soon ? <Badge tone="warn" dot>{date(g.expires_at)}</Badge> : date(g.expires_at)}</Td>
                <Td last right>
                  {num(g.changes)}
                  {g.last_change_at && <div className="text-xs font-normal text-stone-500">ล่าสุด {ago(g.last_change_at, now)}</div>}
                </Td>
              </tr>
            );
          })}
        </Table>
      )}
    </Panel>
  );
}

/** Shops each partner sold and what those shops sold in 30 days. */
export function PartnerSales({ rows }: { rows: PlatformAttention["partners"] }) {
  return (
    <Panel title="พาร์ตเนอร์" description="ร้านที่แต่ละพาร์ตเนอร์ขาย และยอดขายของร้านเหล่านั้นใน 30 วัน">
      <BarList
        format={thbRound}
        emptyText="ยังไม่มีพาร์ตเนอร์"
        items={rows.map((p) => ({
          key: p.id,
          label: p.name,
          detail: `${num(p.shops)} ร้าน · ค่าคอมมิชชัน ${(Number(p.commission_rate) * 100).toLocaleString("th-TH", { maximumFractionDigits: 1 })}%`,
          value: Number(p.sales),
        }))}
      />
    </Panel>
  );
}

/** Placeholder in the page's shape while the lists load. */
export function AdminSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="กำลังโหลดภาพรวมแพลตฟอร์ม">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-80 lg:col-span-2" />
        <Skeleton className="h-80" />
      </div>
    </div>
  );
}
