"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { baht, isLongWait, sessionClock, toBaht, type ChosenModifier } from "@rm/restaurant";
import { MenuList } from "@/components/customer-menu/menu-list";
import { ModifierDialog } from "@/components/modifier-dialog";
import { groupsFor, toModifierGroups } from "@/lib/menu/modifiers";
import { resolveTheme, themeToCssVars } from "@rm/platform/tenancy";
import { ErrorNotice, Tabs, Skeleton, useToast } from "@/components/ui";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useNow } from "@/hooks/use-now";
import { useOnline } from "@/hooks/use-online";
import { thb } from "@/lib/format";
import { menuImageUrl } from "@/lib/images/urls";
import { ShopBanner } from "@/components/shop-banner";
import { tableSource, type QrSource } from "./api-client";
import type { QrMenuItem, QrNotice } from "./schema";
import { useQrPromo } from "./hooks/use-qr-promo";
import { useQrCart } from "./hooks/use-qr-cart";
import { CartSheet } from "./ui/cart-sheet";
import { PromoCode } from "./ui/promo-code";
import { OrderStatusList } from "./ui/order-status-list";

type Tab = "menu" | "orders";

/** Why the page cannot order, and what to do about it. */
const NOTICES: Record<QrNotice, string> = {
  off: "ร้านนี้ปิดการสั่งผ่าน QR อยู่ ดูเมนูแล้วสั่งกับพนักงานได้เลย",
  visit_only: "QR นี้ใช้ดูเมนูได้อย่างเดียว ถ้าจะสั่งอาหาร ขอ QR ของโต๊ะจากพนักงาน",
  ended: "โต๊ะนี้ปิดแล้ว QR นี้สั่งอาหารไม่ได้อีก ถ้ายังนั่งอยู่ ขอ QR ใหม่จากพนักงาน",
  not_open: "โต๊ะนี้ยังไม่เปิดรับออร์เดอร์ ดูเมนูได้ก่อน หรือเรียกพนักงานเพื่อเปิดโต๊ะ",
  billing: "โต๊ะนี้กำลังเช็กบิล ถ้าจะสั่งเพิ่ม เรียกพนักงาน",
};

/** Container for customer self-ordering from a table's QR code. */
export function QrOrderScreen({ token }: { token: string }) {
  const source = useMemo(() => tableSource(token), [token]);
  return <QrOrderView source={source} />;
}

/** The ordering page itself; `source` must stay the same object between renders. */
export function QrOrderView({ source }: { source: QrSource }) {
  // No login for customers, so no Realtime: poll instead.
  const menuQuery = useLiveQuery(`menu:${source.key}`, source.menu, null, 60_000);
  const ordersQuery = useLiveQuery(`orders:${source.key}`, source.orders, null, 15_000);
  const { cart, dispatch, count, state: sendState, submit, stop } = useQrCart(source);
  const online = useOnline();
  const { promo, busy: promoBusy, error: promoError, set: setPromo } = useQrPromo(source);
  const toast = useToast();
  const now = useNow(30_000);
  const [tab, setTab] = useState<Tab>("menu");
  const [category, setCategory] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [picking, setPicking] = useState<QrMenuItem | null>(null);
  const modifierGroups = useMemo(() => toModifierGroups(menuQuery.data?.modifierGroups ?? []), [menuQuery.data]);

  const menu = menuQuery.data;
  const waitingLines = (ordersQuery.data ?? []).filter((l) => l.status === "waiting");
  const waiting = waitingLines.length > 0;
  const waitedLong = waitingLines.some((l) => isLongWait(l.orderedAt, now, 120_000));
  // Staff decided: whether the next order waits has changed too.
  const reloadMenu = menuQuery.reload;
  const wasWaiting = useRef(waiting);
  useEffect(() => {
    if (wasWaiting.current === waiting) return;
    wasWaiting.current = waiting;
    reloadMenu();
  }, [waiting, reloadMenu]);
  const included = useMemo(() => new Set(menu?.session?.buffet?.includedItemIds ?? []), [menu]);
  const inCart = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of cart.lines) m.set(l.menuItemId, (m.get(l.menuItemId) ?? 0) + l.qty);
    return m;
  }, [cart]);
  const subtotal = cart.lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
  const style = useMemo(
    () => (menu ? (themeToCssVars(resolveTheme(menu.shop.theme, menu.branch.theme)) as React.CSSProperties) : undefined),
    [menu],
  );

  if (!menu) {
    return menuQuery.error ? (
      <main className="mx-auto max-w-md p-6"><ErrorNotice message={menuQuery.error} onRetry={menuQuery.reload} /></main>
    ) : (
      <Skeleton className="m-4 h-[80vh]" />
    );
  }

  const promoCode = <PromoCode promo={promo} busy={promoBusy} error={promoError} onSet={setPromo} />;
  const round = menu.session?.buffet?.round ?? null;
  const includedInCart = cart.lines.filter((l) => included.has(l.menuItemId)).reduce((n, l) => n + l.qty, 0);
  const used = new Set([...menu.items, ...menu.soldOutItems].map((i) => i.categoryId));
  const inCategory = (i: QrMenuItem) => category === null || i.categoryId === category;
  // Customers only see the buffet countdown, so the seated time is irrelevant here.
  const clock = menu.session?.dueAt ? sessionClock(new Date(now), menu.session.dueAt, new Date(now)) : null;

  /** Items with options open the picker first. Buffet-included items cost nothing, add-ons still do. */
  function add(i: QrMenuItem, modifiers?: ChosenModifier[]) {
    if (round && included.has(i.menuItemId) && includedInCart >= round.remaining) {
      toast.info(`รอบนี้สั่งครบ ${round.max} จานแล้ว`, `สั่งรอบใหม่ได้ ${round.endsAtLocal} น.`);
      return;
    }
    if (!modifiers && groupsFor(i.modifierGroupIds, modifierGroups).length > 0) {
      setPicking(i);
      return;
    }
    const price = included.has(i.menuItemId) ? baht(0) : baht(i.price);
    dispatch({ type: "add", item: { menuItemId: i.menuItemId, name: i.name, price, stationKey: i.stationKey, modifiers } });
    setPicking(null);
  }

  async function confirm() {
    const result = await submit();
    if (result.ok) {
      setCartOpen(false);
      setSubmitError(null);
      if (result.waiting) toast.success("ส่งแล้ว รอพนักงานรับออร์เดอร์", "ออร์เดอร์แรกของโต๊ะเข้าครัวหลังพนักงานกดรับ");
      else toast.success("ส่งรายการเข้าครัวแล้ว");
      setTab("orders");
      ordersQuery.reload();
    } else {
      setSubmitError(result.message);
      if (result.closed) menuQuery.reload();
    }
  }

  return (
    <div style={style} className="min-h-dvh bg-[var(--brand-bg)] pb-28 font-[family-name:var(--brand-font)] text-[var(--brand-fg)]">
      <div className="mx-auto max-w-2xl">
        <ShopBanner name={menu.shop.name} note={`${menu.branch.name} · โต๊ะ ${menu.session?.label ?? menu.table}`}
          logoUrl={menu.shop.logoPath && menuImageUrl(menu.shop.logoPath)} coverUrl={menu.shop.coverPath && menuImageUrl(menu.shop.coverPath)}>
          {clock?.remainingMinutes != null && (
            <span className="rounded-lg bg-[var(--brand-accent)] px-3 py-1 text-sm font-medium text-black">
              {clock.remainingMinutes >= 0 ? `เหลือ ${clock.remainingMinutes} นาที` : "หมดเวลาบุฟเฟต์"}
            </span>
          )}
        </ShopBanner>
      </div>
      <header className="sticky top-0 z-10 bg-[var(--brand-bg)] px-4 pt-3">
        <div className="mx-auto max-w-2xl space-y-3">
        {round && (
          <p className="rounded-lg bg-[var(--brand-accent)]/30 px-3 py-2 text-sm">
            บุฟเฟต์รอบนี้สั่งได้อีก <span className="font-semibold tabular-nums">{Math.max(0, round.remaining - includedInCart)}</span> จาน
            {" "}(รอบละ {round.max} จาน · รอบใหม่ {round.endsAtLocal} น.)
          </p>
        )}
        <Tabs<Tab>
          tone="themed"
          label="หน้า"
          options={[{ value: "menu", label: "เมนู" }, { value: "orders", label: "รายการที่สั่ง" }]}
          value={tab}
          onChange={setTab}
        />
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pt-3">
        {!online ? (
          <p role="status" className="mb-3 rounded-[var(--brand-radius)] border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            มือถือเครื่องนี้ไม่มีสัญญาณ เลือกเมนูต่อได้ ตะกร้าไม่หาย
          </p>
        ) : menu.orderingOpen && menu.shopUnreachable && (
          <p role="status" className="mb-3 rounded-[var(--brand-radius)] border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            อินเทอร์เน็ตของร้านอาจมีปัญหา ร้านอาจยังไม่เห็นออร์เดอร์จากหน้านี้ เรียกพนักงานเพื่อสั่งได้เลย
          </p>
        )}
        {!menu.orderingOpen && (
          <p role="status" className="mb-3 rounded-[var(--brand-radius)] border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            {NOTICES[menu.notice ?? "not_open"]}
          </p>
        )}
        {menu.firstOrderWaits && (
          <p role="status" className="mb-3 rounded-[var(--brand-radius)] border border-stone-200 bg-white p-3 text-sm text-stone-700">
            {waitedLong ? "ออร์เดอร์ยังไม่เข้าครัว ระบบกำลังเตือนพนักงานอยู่ ถ้ารีบ เรียกพนักงานที่โต๊ะได้เลย" : waiting ? "ออร์เดอร์แรกกำลังรอพนักงานรับ เมื่อรับแล้วสั่งเพิ่มเข้าครัวได้เลย" : "ออร์เดอร์แรกของโต๊ะ พนักงานจะกดรับก่อนเข้าครัว"}
          </p>
        )}
        {tab === "menu" ? (
          <>
            <Tabs<string | null>
              tone="themed"
              label="หมวดเมนู"
              options={[{ value: null, label: "ทั้งหมด" }, ...menu.categories.filter((c) => used.has(c.id)).map((c) => ({ value: c.id, label: c.name }))]}
              value={category}
              onChange={setCategory}
            />
            <div className="h-3" aria-hidden />
            <MenuList
              items={menu.items.filter(inCategory)}
              soldOut={menu.soldOutItems.filter(inCategory)}
              included={included}
              inCart={inCart}
              canOrder={menu.orderingOpen}
              onAdd={(i) => add(i)}
            />
          </>
        ) : ordersQuery.error && !ordersQuery.data ? (
          <ErrorNotice message={ordersQuery.error} onRetry={ordersQuery.reload} />
        ) : (
          <div className="space-y-5">
            <OrderStatusList lines={ordersQuery.data ?? []} />
            {promoCode}
          </div>
        )}
      </main>

      {count > 0 && (
        <div className="fixed inset-x-0 bottom-0 bg-[var(--brand-bg)] px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="mx-auto flex h-14 w-full max-w-2xl items-center justify-between rounded-[var(--brand-radius)] bg-[var(--brand-primary)] px-5 text-lg font-medium text-[var(--brand-primary-fg)]"
          >
            <span>ตะกร้า ({count})</span>
            <span className="tabular-nums">{thb(toBaht(subtotal))}</span>
          </button>
        </div>
      )}

      <CartSheet
        open={cartOpen}
        cart={cart}
        subtotal={subtotal}
        state={sendState}
        onStop={stop}
        error={submitError}
        promoCode={promoCode}
        onAction={dispatch}
        onSubmit={confirm}
        onClose={() => setCartOpen(false)}
      />
      {picking && (
        <ModifierDialog key={picking.menuItemId} open size="lg" itemName={picking.name}
          basePrice={included.has(picking.menuItemId) ? baht(0) : baht(picking.price)}
          groups={groupsFor(picking.modifierGroupIds, modifierGroups)}
          onConfirm={(mods) => add(picking, mods)} onClose={() => setPicking(null)} />
      )}
    </div>
  );
}
