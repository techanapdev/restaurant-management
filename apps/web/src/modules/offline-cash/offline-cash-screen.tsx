"use client";
import { useMemo, useState, useSyncExternalStore } from "react";
import {
  deviceBlock, formatOfflineSlip, formatTHB, isUnsynced, newId, OFFLINE_BLOCK_TEXT, offlineBill, tableBlock, withDeviceOrders,
  type OfflinePayment,
} from "@rm/restaurant";
import { Badge, Button, EmptyState, ErrorNotice, Icon, LinkButton, Skeleton, useToast } from "@/components/ui";
import { useNow } from "@/hooks/use-now";
import { time } from "@/lib/format";
import { printText } from "@/lib/print";
import { useOfflineCash } from "./hooks/use-offline-cash";
import { offlineCash } from "./lib/offline-cash";
import { openPos } from "./lib/paths";
import { CashPanel } from "./ui/cash-panel";
import { MyPayments } from "./ui/my-payments";
import { TableList } from "./ui/table-list";

const noop = () => () => {};
/** ?session= as the browser has it: without a connection the page itself is a stored copy made for any table. */
const askedSession = () => new URLSearchParams(window.location.search).get("session");

/** Take cash for open tables while the internet is down. Works from what this device stored. */
export function OfflineCashScreen({ tenantId, branchId, userId }: { tenantId: string; branchId: string; userId: string }) {
  const { ready, offline, needsLogin, sending, snapshot, payments, orders, refused } = useOfflineCash();
  const now = useNow();
  const toast = useToast();
  const asked = useSyncExternalStore(noop, askedSession, () => null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ payment: OfflinePayment; slip: string } | null>(null);

  const block = deviceBlock(snapshot, userId, now);
  const rows = useMemo(() => {
    if (!snapshot || block) return [];
    const device = { paid: new Set(payments.map((p) => p.sessionId)), refused };
    return withDeviceOrders(snapshot.tables, orders).map((table) => {
      const why = tableBlock(table, device);
      return { table, block: why, total: why ? 0 : offlineBill(table, snapshot.policy).total };
    });
  }, [snapshot, block, payments, orders, refused]);

  const base = `/t/${tenantId}/b/${branchId}`;
  const selected = rows.find((r) => r.table.id === (chosen ?? asked) && !r.block)?.table;

  async function take(tendered: number) {
    if (!snapshot?.drawer || !selected || busy) return;
    const totals = offlineBill(selected, snapshot.policy);
    const payment: OfflinePayment = {
      id: newId(), tenantId, branchId, sessionId: selected.id, label: selected.label, drawerId: snapshot.drawer.id,
      total: totals.total, tendered, takenBy: userId, takenAt: new Date().toISOString(), lines: selected.lines,
    };
    setBusy(true);
    try {
      if (!(await offlineCash().take(payment))) {
        toast.error("โต๊ะนี้รับเงินบนเครื่องนี้ไปแล้ว");
        return;
      }
      setDone({ payment, slip: formatOfflineSlip(payment, { shopName: snapshot.shopName, branchName: snapshot.branchName, policy: snapshot.policy, totals }) });
      setChosen(null);
    } catch {
      toast.error("บันทึกในเครื่องไม่สำเร็จ", "ยังไม่ได้บันทึกการรับเงิน ลองอีกครั้ง หรือจดไว้แล้วแจ้งผู้จัดการ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-dvh content-start md:h-dvh md:grid-cols-[minmax(0,1fr)_380px] md:content-stretch">
      <section className="flex min-h-0 flex-col gap-4 p-4 md:overflow-y-auto">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button size="sm" variant="secondary" onClick={() => openPos({ tenantId, branchId })}><Icon name="chevron-left" size={16} />POS</Button>
            <h1 className="text-lg font-semibold">รับเงินสดออฟไลน์</h1>
          </div>
          {offline ? <Badge tone="warn" dot>ออฟไลน์</Badge> : <Badge tone="success" dot>ออนไลน์</Badge>}
        </header>

        {needsLogin && <ErrorNotice message="เข้าสู่ระบบใหม่เพื่อส่งเงินสดที่รับไว้ รายการยังอยู่ในเครื่องนี้" />}

        <MyPayments mine={payments.filter((p) => p.takenBy === userId)} others={payments.filter((p) => p.takenBy !== userId && isUnsynced(p)).length}
          canSend={!offline && !needsLogin} sending={sending} onRetry={() => void offlineCash().flush(true)}
          onDismiss={(id) => void offlineCash().dismissReviewed(id)} />

        {!ready ? <Skeleton className="h-64" /> : !offline ? (
          <EmptyState icon="wifi" title="ตอนนี้ออนไลน์อยู่"
            action={<LinkButton href={asked ? `${base}/checkout/${asked}` : `${base}/floor`} variant="primary">{asked ? "ไปหน้าเช็กบิล" : "ไปผังโต๊ะ"}</LinkButton>}>
            รับเงินที่หน้าเช็กบิลตามปกติ หน้านี้ใช้เมื่อเน็ตหลุด
          </EmptyState>
        ) : block ? (
          <EmptyState icon="wifi-off" title="รับเงินสดแบบออฟไลน์ไม่ได้">{OFFLINE_BLOCK_TEXT[block]}</EmptyState>
        ) : (
          <>
            <div role="note" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <p className="font-medium">ให้เครื่องเดียวรับเงินระหว่างที่เน็ตหลุด</p>
              <p>เครื่องอื่นไม่รู้ว่าโต๊ะไหนจ่ายแล้ว ถ้ารับซ้ำ ระบบจะส่งให้ผู้จัดการตรวจเมื่อกลับมาออนไลน์</p>
            </div>
            <section className="space-y-2">
              <h2 className="font-semibold">โต๊ะที่เปิดอยู่ <span className="text-sm font-normal text-stone-600">ข้อมูลเมื่อ {time(new Date(snapshot!.savedAt))}</span></h2>
              {rows.length === 0 ? <EmptyState title="ไม่มีโต๊ะที่เปิดอยู่" />
                : <TableList rows={rows} selectedId={selected?.id ?? null} onSelect={(id) => { setChosen(id); setDone(null); }} />}
            </section>
          </>
        )}
      </section>

      <aside className="border-t border-stone-200 bg-white p-4 md:overflow-y-auto md:border-l md:border-t-0">
        {done ? (
          <div className="space-y-4" role="status">
            <h2 className="text-lg font-semibold">รับเงินแล้ว · {done.payment.label}</h2>
            <p>เงินทอน <span className="block text-3xl font-bold tabular-nums">{formatTHB(done.payment.tendered - done.payment.total)}</span></p>
            <p className="text-sm text-stone-600">บันทึกในเครื่องนี้แล้ว จะส่งเองเมื่อกลับมาออนไลน์ ใบเสร็จจริงออกได้หลังจากนั้น</p>
            <Button size="lg" className="w-full" onClick={() => void printText(done.slip)}><Icon name="printer" size={18} />พิมพ์ใบรับเงินชั่วคราว</Button>
            <Button variant="secondary" className="w-full" onClick={() => setDone(null)}>โต๊ะถัดไป</Button>
          </div>
        ) : offline && !block && selected ? (
          <CashPanel key={selected.id} table={selected} totals={offlineBill(selected, snapshot!.policy)} policy={snapshot!.policy} busy={busy} onTake={(t) => void take(t)} />
        ) : (
          <p className="py-8 text-center text-sm text-stone-600">{offline && !block ? "แตะโต๊ะที่จะรับเงิน" : "ไม่มีรายการให้รับเงิน"}</p>
        )}
      </aside>
    </div>
  );
}
