"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { cartToSyncOrder, orderRef, priceFor, type ChosenModifier, type OrderChannel } from "@rm/restaurant";
import { signOut } from "@/app/login/actions";
import { ModifierDialog } from "@/components/modifier-dialog";
import { groupsFor, toModifierGroups } from "@/lib/menu/modifiers";
import { menuItemPrices } from "./lib/menu-prices";
import { ErrorNotice, Skeleton, Toast } from "@/components/ui";
import { useServiceWorker } from "@/hooks/use-service-worker";
import { useToast } from "@/hooks/use-toast";
import { useCart } from "./hooks/use-cart";
import { useKitchenPrinting } from "./hooks/use-kitchen-printing";
import { useOrderQueue } from "./hooks/use-order-queue";
import { usePosData } from "./hooks/use-pos-data";
import { deviceId } from "./lib/device";
import { CartPanel } from "./ui/cart-panel";
import { CategoryTabs } from "./ui/category-tabs";
import { MenuGrid } from "./ui/menu-grid";
import { SyncStatus } from "./ui/sync-status";

import { BillingSettings, PayTimingSettings, type PosMenu, type PosTable } from "./schema";

type MenuItem = PosMenu["items"][number];
const CHANNEL_TICKET_LABEL: Partial<Record<OrderChannel, string>> = { takeaway: "กลับบ้าน", delivery: "เดลิเวอรี" };
const DEFAULT_BILLING = BillingSettings.parse(undefined);

/** Container: wires POS hooks to presentational components. */
export function PosScreen({ tenantId, branchId, table, canSettle }: {
  tenantId: string;
  branchId: string;
  table: PosTable | null;
  /** The user may take payment (shows "send and pay" for takeaway). */
  canSettle: boolean;
}) {
  const router = useRouter();
  useServiceWorker();
  const { config, menu, source, reload } = usePosData(branchId);
  const queue = useOrderQueue();
  const { cart, dispatch, totals } = useCart(config?.billing ?? DEFAULT_BILLING);
  const printing = useKitchenPrinting(config?.ticketsByBridge ? [] : (config?.stations ?? []));
  const [category, setCategory] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [picking, setPicking] = useState<MenuItem | null>(null);
  const modifierGroups = useMemo(() => toModifierGroups(menu?.modifierGroups ?? []), [menu]);
  const toast = useToast();

  const items = useMemo(
    () => (menu?.items ?? []).filter((i) => category === null || i.categoryId === category),
    [menu, category],
  );

  if (source === "loading") return <Skeleton className="m-6 h-[70vh]" />;
  if (!config || !menu) {
    return (
      <div className="m-6">
        <ErrorNotice message="โหลดเมนูไม่ได้ และยังไม่มีเมนูที่บันทึกไว้ในเครื่องนี้" onRetry={reload} />
      </div>
    );
  }

  /** Items with options open the picker first; others go straight into the cart. */
  function add(i: MenuItem, modifiers?: ChosenModifier[]) {
    if (!modifiers && groupsFor(i.modifierGroupIds, modifierGroups).length > 0) {
      setPicking(i);
      return;
    }
    const prices = menuItemPrices(i);
    dispatch({
      type: "add",
      item: { menuItemId: i.menuItemId, name: i.name, price: prices.dineIn, takeawayPrice: prices.takeaway, deliveryPrice: prices.delivery, stationKey: i.stationKey, modifiers },
    });
    setPicking(null);
  }

  // Orders taken at the counter follow the branch's policy (a cafe takes payment first).
  // (Parsed again: a config cached offline before this setting existed has none.)
  const counterPayTiming = table
    ? null
    : PayTimingSettings.parse(config.payTiming)[cart.channel === "dine_in" ? "dine_in" : "takeaway"];

  /** Save the order on this device (it uploads in the background); with `payNow`, upload it and open checkout. */
  async function submit(payNow = false) {
    if (!config) return;
    setSubmitting(true);
    try {
      // A table party is always dine-in and pays at the end, whatever the switch last said.
      const order = cartToSyncOrder(table ? { ...cart, channel: "dine_in" } : cart, {
        tenantId: config.tenantId,
        branchId: config.branchId,
        deviceId: deviceId(),
        sessionId: table?.sessionId ?? null,
        payTiming: counterPayTiming ?? "after",
      });
      await queue.enqueue(order); // safe on this device from here on
      dispatch({ type: "clear" });
      toast.show(`บันทึกออร์เดอร์ #${orderRef(order.order.id)} แล้ว`);
      await printing.printOrder(order.order.id, cart, table ? `โต๊ะ ${table.label}` : CHANNEL_TICKET_LABEL[cart.channel] ?? "ทานที่ร้าน");
      if (payNow) {
        // Counter orders get a counter party on the server, with the order's id.
        const upload = await queue.uploadNow(order.order.id);
        if (upload === "synced") router.push(`/t/${tenantId}/b/${branchId}/checkout/${order.order.id}?bill=1`);
        else if (upload === "queued") toast.show("ยังส่งออร์เดอร์ไม่ได้ (ออฟไลน์) เก็บเงินได้ที่ผังโต๊ะเมื่อออนไลน์");
        else toast.show("เซิร์ฟเวอร์ไม่รับออร์เดอร์นี้ ตรวจสอบที่สถานะการส่ง");
      }
    } catch {
      toast.show("บันทึกออร์เดอร์ไม่สำเร็จ ลองอีกครั้ง");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid h-dvh grid-rows-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_320px] md:grid-rows-1 lg:grid-cols-[minmax(0,1fr)_380px]">
      <section className="flex min-h-0 flex-col gap-4 overflow-hidden p-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href={`/t/${tenantId}/b/${branchId}/floor`} className="rounded-lg px-2 py-1 text-sm text-amber-800 ring-1 ring-amber-300 hover:bg-amber-50">
              ← ผังโต๊ะ
            </Link>
            <h1 className="text-lg font-semibold">
              {config.branchName} · {table ? `โต๊ะ ${table.label}` : "POS"}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <SyncStatus
              online={queue.online}
              pending={queue.pending}
              rejected={queue.rejected}
              syncing={queue.syncing}
              needsLogin={queue.needsLogin}
              menuSource={source}
            />
            <form action={signOut}>
              <button type="submit" className="h-10 rounded-lg px-3 text-sm text-stone-600 ring-1 ring-stone-300 hover:bg-stone-100">
                สลับผู้ใช้
              </button>
            </form>
            {printing.hasPrinters && (
              <label className="flex items-center gap-1.5 text-sm text-stone-600">
                <input type="checkbox" checked={printing.enabled} onChange={(e) => printing.setEnabled(e.target.checked)} />
                พิมพ์ใบครัว
              </label>
            )}
          </div>
        </header>
        <CategoryTabs categories={menu.categories} selected={category} onSelect={setCategory} />
        <div className="@container min-h-0 flex-1 overflow-y-auto">
          <MenuGrid items={items} onAdd={add} channel={table ? "dine_in" : cart.channel} />
        </div>
      </section>
      <CartPanel
        cart={cart}
        totals={totals}
        vatMode={config.billing.vatMode}
        tableLabel={table?.label ?? null}
        submitting={submitting}
        onAction={dispatch}
        canPayNow={canSettle && counterPayTiming === "before"}
        onSubmit={() => void submit()}
        onSubmitAndPay={() => void submit(true)}
      />
      {picking && (
        <ModifierDialog key={picking.menuItemId} open itemName={picking.name} basePrice={priceFor(menuItemPrices(picking), table ? "dine_in" : cart.channel)}
          groups={groupsFor(picking.modifierGroupIds, modifierGroups)}
          onConfirm={(mods) => add(picking, mods)} onClose={() => setPicking(null)} />
      )}
      <Toast message={toast.message} />
    </div>
  );
}
