"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { cartToSyncOrder, deliveryLabel, onSaleAt, orderRef, priceFor, soldOutInCart, type ChosenModifier, type OrderChannel } from "@rm/restaurant";
import { DashboardLink, SwitchUser } from "@/components/dashboard-link";
import { ModifierDialog } from "@/components/modifier-dialog";
import { groupsFor, toModifierGroups } from "@/lib/menu/modifiers";
import { menuItemPrices, withSoldOut } from "./lib/menu-prices";
import { ErrorNotice, Icon, LinkButton, Skeleton, Switch, useToast } from "@/components/ui";
import { PageTour } from "@/components/tour/page-tour";
import { SoldOutButton } from "@/modules/sold-out/sold-out-button";
import { PickupQueueButton } from "@/modules/pickup/pickup-queue-button";
import { pickupNumber } from "@/modules/pickup/lib/pickup-number";
import { PrintAlerts } from "@/modules/printing/print-alerts";
import { useCart } from "./hooks/use-cart";
import { useKitchenPrinting } from "./hooks/use-kitchen-printing";
import { useOrderQueue } from "./hooks/use-order-queue";
import { usePosData } from "./hooks/use-pos-data";
import { connection } from "@/lib/connection";
import { deviceId } from "@/lib/device-id";
import { useNow } from "@/hooks/use-now";
import { useScreenPresence } from "@/hooks/use-screen-presence";
import { RejectedOrders } from "./rejected-orders";
import { UnsentOrdersNotice } from "./unsent-orders";
import { openOfflineCash } from "@/modules/offline-cash/lib/paths";
import { OfflineCashStatus } from "@/modules/offline-cash/offline-cash-status";
import { PreorderNotice } from "@/modules/preorder/preorder-notice";
import { useWaitingOrders, WaitingOrdersNotice } from "@/modules/table-qr/waiting-orders";
import { CartPanel } from "./ui/cart-panel";
import { CategoryTabs } from "./ui/category-tabs";
import { MenuGrid } from "./ui/menu-grid";
import { SyncStatus } from "./ui/sync-status";

import type { PosMenu, PosTable } from "./schema";
import { counterPayTiming as payTimingFor, DEFAULT_BILLING } from "./settings";

type MenuItem = PosMenu["items"][number];
const CHANNEL_TICKET_LABEL: Partial<Record<OrderChannel, string>> = { takeaway: "กลับบ้าน", delivery: "เดลิเวอรี" };

/** Container: wires POS hooks to presentational components. */
export function PosScreen({ tenantId, branchId, table, canSettle, seesDashboard }: {
  tenantId: string;
  branchId: string;
  table: PosTable | null;
  /** The user may take payment (shows "send and pay" for takeaway). */
  canSettle: boolean;
  /** May open the branch dashboard (report.read); others get no link to it. */
  seesDashboard: boolean;
}) {
  const router = useRouter();
  const { config, menu, source, reload } = usePosData(branchId);
  const queue = useOrderQueue();
  const waitingOrders = useWaitingOrders(branchId);
  const { cart, dispatch, totals } = useCart(config?.billing ?? DEFAULT_BILLING);
  const printing = useKitchenPrinting(config?.stations ?? [], config?.ticketsByBridge ?? false);
  useScreenPresence(branchId, "pos");
  const [category, setCategory] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [picking, setPicking] = useState<MenuItem | null>(null);
  const modifierGroups = useMemo(() => toModifierGroups(menu?.modifierGroups ?? []), [menu]);
  const toast = useToast();

  const soldOut = useMemo(() => new Set((menu?.soldOutItems ?? []).map((i) => i.menuItemId)), [menu]);
  const now = useNow(30_000);
  const timezone = config?.timezone ?? "Asia/Bangkok";
  /** Outside their hours: customers can't order them, staff still may. */
  const offHours = useMemo(
    () => new Set((menu?.items ?? []).filter((i) => !onSaleAt(i.saleTimes, new Date(now), timezone)).map((i) => i.menuItemId)),
    [menu, now, timezone],
  );
  const items = useMemo(() => {
    const shown = (menu ? withSoldOut(menu) : []).filter((i) => category === null || i.categoryId === category);
    return [...shown.filter((i) => !offHours.has(i.menuItemId)), ...shown.filter((i) => offHours.has(i.menuItemId))];
  }, [menu, category, offHours]);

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
    : payTimingFor(config.payTiming, cart.channel === "dine_in" ? "dine_in" : "takeaway");

  /** Save the order on this device (it uploads in the background); with `payNow`, upload it and open checkout. */
  async function submit(payNow = false) {
    if (!config) return;
    // Offline this list may be old: the order is kept, and the server has the last word.
    const gone = source === "live" ? soldOutInCart(cart, soldOut) : [];
    if (gone.length > 0) {
      toast.error(`${gone.join(", ")} หมดแล้ว`, "เอาออกจากตะกร้าก่อนส่ง");
      return;
    }
    const where = table ? `โต๊ะ ${table.label}` : cart.delivery ? deliveryLabel(cart.delivery) : CHANNEL_TICKET_LABEL[cart.channel] ?? "ทานที่ร้าน";
    setSubmitting(true);
    try {
      let order: ReturnType<typeof cartToSyncOrder>;
      try {
        // A table party is always dine-in and pays at the end, whatever the switch last said.
        order = { where, ...cartToSyncOrder(table ? { ...cart, channel: "dine_in" } : cart, {
          tenantId: config.tenantId,
          branchId: config.branchId,
          deviceId: deviceId(),
          sessionId: table?.sessionId ?? null,
          payTiming: counterPayTiming ?? "after",
        }) };
        await queue.enqueue(order); // safe on this device from here on
      } catch {
        toast.error("บันทึกออร์เดอร์ไม่สำเร็จ", "ลองอีกครั้ง");
        return;
      }
      dispatch({ type: "clear" });
      toast.success(`บันทึกออร์เดอร์ #${orderRef(order.order.id)} แล้ว`);
      // The order is saved: a printer problem must not read as a failed order (staff would key it in twice).
      // Not awaited: some browsers never say a print ended, and checkout must not wait for that.
      const numbered = !!config.pickup && !table && cart.channel !== "delivery" && connection.isOnline();
      void (numbered ? pickupNumber(order.order.id, () => queue.uploadNow(order.order.id)) : Promise.resolve(null))
        .then((number) => {
          if (number) toast.info(`คิว ${number}`, "แจ้งเลขนี้กับลูกค้า");
          return printing.printOrder(order, number ? `คิว ${number} · ${where}` : where);
        })
        .catch(() => toast.error("พิมพ์ใบครัวไม่สำเร็จ", "ออร์เดอร์บันทึกแล้ว แจ้งครัวด้วยตัวเอง"));
      if (payNow) {
        // Counter orders get a counter party on the server, with the order's id.
        const upload = await queue.uploadNow(order.order.id);
        if (upload === "synced") router.push(`/t/${tenantId}/b/${branchId}/checkout/${order.order.id}?bill=1`);
        else if (upload === "queued" && !connection.isOnline()) openOfflineCash({ tenantId, branchId }, order.order.id);
        else if (upload === "queued") toast.info("ออฟไลน์ ยังส่งออร์เดอร์ไม่ได้", "ระบบจะส่งให้เมื่อกลับมาออนไลน์ เก็บเงินได้ที่ผังโต๊ะ");
        else toast.error("เซิร์ฟเวอร์ไม่รับออร์เดอร์นี้", "ตรวจสอบที่สถานะการส่ง");
      }
    } catch {
      // Only the upload for "send and pay" gets here; the order itself is saved and will upload later.
      toast.error("ยังส่งออร์เดอร์ไม่ได้", "ระบบจะส่งให้อัตโนมัติ เก็บเงินได้ที่ผังโต๊ะ");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid h-dvh grid-rows-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_320px] md:grid-rows-1 lg:grid-cols-[minmax(0,1fr)_380px]">
      <section className="flex min-h-0 flex-col gap-4 overflow-hidden p-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {seesDashboard && <DashboardLink tenantId={tenantId} branchId={branchId} />}
            <LinkButton href={`/t/${tenantId}/b/${branchId}/floor`} size="sm" variant="secondary">
              <Icon name="chevron-left" size={16} />ผังโต๊ะ
            </LinkButton>
            <h1 className="text-lg font-semibold">
              {config.branchName} · {table ? `โต๊ะ ${table.label}` : "POS"}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SyncStatus
              online={queue.online}
              pending={queue.pending}
              rejected={queue.rejected}
              syncing={queue.syncing}
              needsLogin={queue.needsLogin}
              onReview={() => setReviewing(true)}
              menuSource={source}
            />
            <PageTour screen="pos" />
            <SoldOutButton branchId={branchId} onChanged={reload} />
            {config.pickup && <PickupQueueButton branchId={branchId} />}
            <OfflineCashStatus sessionId={table?.sessionId} />
            {printing.hasPrinters && (
              <Switch label="พิมพ์ใบครัว" checked={printing.enabled} onChange={printing.setEnabled} />
            )}
            <SwitchUser />
          </div>
        </header>
        <UnsentOrdersNotice queue={queue} onPrint={printing.printUnsent} />
        <PrintAlerts branchId={branchId} />
        <WaitingOrdersNotice waiting={waitingOrders} />
        <PreorderNotice tenantId={tenantId} branchId={branchId} />
        <CategoryTabs categories={menu.categories} selected={category} onSelect={setCategory} />
        <div data-tour="pos-menu" className="@container min-h-0 flex-1 overflow-y-auto">
          <MenuGrid items={items} soldOut={soldOut} offHours={offHours} onAdd={add} channel={table ? "dine_in" : cart.channel} />
        </div>
      </section>
      <CartPanel
        cart={cart}
        totals={totals}
        soldOut={soldOut}
        vatMode={config.billing.vatMode}
        tableLabel={table?.label ?? null}
        deliveryApps={config.deliveryApps ?? []}
        submitting={submitting}
        onAction={dispatch}
        canPayNow={canSettle && counterPayTiming === "before"}
        onSubmit={() => void submit()}
        onSubmitAndPay={() => void submit(true)}
      />
      <RejectedOrders branchId={branchId} queue={queue} soldOut={soldOut} open={reviewing} onClose={() => setReviewing(false)} />
      {picking && (
        <ModifierDialog key={picking.menuItemId} open itemName={picking.name} basePrice={priceFor(menuItemPrices(picking), table ? "dine_in" : cart.channel)}
          groups={groupsFor(picking.modifierGroupIds, modifierGroups)}
          onConfirm={(mods) => add(picking, mods)} onClose={() => setPicking(null)} />
      )}
    </div>
  );
}
