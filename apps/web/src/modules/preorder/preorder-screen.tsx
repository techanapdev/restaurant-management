"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { baht, cartCount, computeBill, modifiersPrice, onSaleAt, priceFor, saleTimesText, toBaht, type ChosenModifier } from "@rm/restaurant";
import { resolveTheme, themeToCssVars } from "@rm/platform/tenancy";
import { CartLines } from "@/components/customer-menu/cart-lines";
import { MenuList, type CustomerMenuItem } from "@/components/customer-menu/menu-list";
import { ModifierDialog } from "@/components/modifier-dialog";
import { ShopBanner } from "@/components/shop-banner";
import { EmptyState, ErrorNotice, Icon, Skeleton, Tabs } from "@/components/ui";
import { useLiveQuery } from "@/hooks/use-live-query";
import { groupsFor, toModifierGroups } from "@/lib/menu/modifiers";
import { thb } from "@/lib/format";
import * as preorderApi from "./api-client";
import type { PreorderMode } from "./constants";
import { usePreorderCart } from "./hooks/use-preorder-cart";
import type { PreorderMenu, PreorderMenuItem } from "./schema";
import { DetailsForm } from "./ui/details-form";
import { ModePicker } from "./ui/mode-picker";

const CHANNEL = { pickup: "takeaway", delivery: "delivery" } as const;
const pricesOf = (i: PreorderMenuItem) => ({
  dineIn: baht(i.price), takeaway: i.takeawayPrice === null ? null : baht(i.takeawayPrice), delivery: i.deliveryPrice === null ? null : baht(i.deliveryPrice),
});

/** The shop's own ordering link: choose dishes, then when and how to receive them. */
export function PreorderScreen({ branchId }: { branchId: string }) {
  const menuQuery = useLiveQuery(`preorder:${branchId}`, (signal) => preorderApi.fetchMenu(branchId, signal), null, 60_000);
  const menu = menuQuery.data;
  if (!menu) {
    return menuQuery.error
      ? <main className="mx-auto max-w-md p-6"><ErrorNotice message={menuQuery.error} onRetry={menuQuery.reload} /></main>
      : <Skeleton className="m-4 h-[80vh]" />;
  }
  return <Ordering branchId={branchId} menu={menu} reload={menuQuery.reload} />;
}

function Ordering({ branchId, menu, reload }: { branchId: string; menu: PreorderMenu; reload: () => void }) {
  const router = useRouter();
  const modes = (["pickup", "delivery"] as const).filter((m) => menu[m]);
  const [chosenMode, setMode] = useState<PreorderMode | null>(null);
  const mode = chosenMode && menu[chosenMode] ? chosenMode : modes[0] ?? "pickup";
  const channel = CHANNEL[mode];
  const { cart: stored, dispatch, sending, place } = usePreorderCart(branchId);
  // Prices follow how it is received, whichever way was chosen when a dish was added.
  const cart = useMemo(() => ({
    ...stored, channel, lines: stored.lines.map((l) => ({ ...l, unitPrice: priceFor(l.prices, channel) + modifiersPrice(l.modifiers) })),
  }), [stored, channel]);
  const [step, setStep] = useState<"menu" | "details">("menu");
  const [category, setCategory] = useState<string | null>(null);
  const [picking, setPicking] = useState<PreorderMenuItem | null>(null);
  const groups = useMemo(() => toModifierGroups(menu.modifierGroups), [menu.modifierGroups]);
  const style = useMemo(() => themeToCssVars(resolveTheme(menu.shop.theme, menu.branch.theme)) as React.CSSProperties, [menu.shop.theme, menu.branch.theme]);

  const open = modes.length > 0 && menu.slots.length > 0;
  const count = cartCount(cart);
  const inCart = new Map<string, number>();
  for (const l of cart.lines) inCart.set(l.menuItemId, (inCart.get(l.menuItemId) ?? 0) + l.qty);
  const fee = mode === "delivery" ? menu.deliveryFee : 0;
  const lines = cart.lines.map((l) => ({ qty: l.qty, unitPrice: l.unitPrice }));
  const totals = computeBill(fee > 0 ? [...lines, { qty: 1, unitPrice: baht(fee) }] : lines, menu.policy);
  const food = toBaht(totals.subtotal) - fee;

  // A dish is offered when some time that can be chosen is within its hours.
  const slots = useMemo(() => menu.slots.map((s) => ({ iso: s, at: new Date(s) })), [menu.slots]);
  const offered = useMemo(
    () => menu.items.filter((i) => !i.saleTimes || slots.length === 0 || slots.some((s) => onSaleAt(i.saleTimes, s.at, menu.timezone))),
    [menu.items, menu.timezone, slots],
  );
  // Only the times every dish in the cart can be had.
  const timed = menu.items.filter((i) => i.saleTimes && inCart.has(i.menuItemId));
  const fitting = slots.filter((s) => timed.every((i) => onSaleAt(i.saleTimes, s.at, menu.timezone))).map((s) => s.iso);

  const shown = offered.filter((i) => category === null || i.categoryId === category)
    .map((i) => ({
      ...i, price: toBaht(priceFor(pricesOf(i), channel)), source: i,
      description: [i.saleTimes && `เฉพาะ ${saleTimesText(i.saleTimes)}`, i.description].filter(Boolean).join(" · ") || null,
    }));
  const used = new Set(offered.map((i) => i.categoryId));

  function add(i: PreorderMenuItem, modifiers?: ChosenModifier[]) {
    if (!modifiers && groupsFor(i.modifierGroupIds, groups).length > 0) {
      setPicking(i);
      return;
    }
    const p = pricesOf(i);
    dispatch({ type: "add", item: { menuItemId: i.menuItemId, name: i.name, price: p.dineIn, takeawayPrice: p.takeaway, deliveryPrice: p.delivery, stationKey: null, modifiers } });
    setPicking(null);
  }

  return (
    <div style={style} className="min-h-dvh bg-[var(--brand-bg)] pb-28 font-[family-name:var(--brand-font)] text-[var(--brand-fg)]">
      <div className="mx-auto max-w-2xl">
        <ShopBanner name={menu.shop.name} note={`สั่งล่วงหน้า · ${menu.branch.name}`} logoUrl={menu.shop.logoUrl} coverUrl={menu.shop.coverUrl} />
        {menu.note && <p className="px-4 pt-3 text-sm opacity-80">{menu.note}</p>}
      </div>

      {step === "details" && count > 0 && open && fitting.length === 0 ? (
        <main className="mx-auto max-w-2xl space-y-4 px-4 pt-3">
          <button type="button" onClick={() => setStep("menu")} className="-ml-1 flex min-h-11 items-center gap-1 font-medium"><Icon name="chevron-left" size={18} />เลือกเมนูเพิ่ม</button>
          <div role="status" className="rounded-[var(--brand-radius)] border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p>เมนูในตะกร้าไม่มีเวลาที่สั่งพร้อมกันได้ เอาบางรายการออก หรือแยกเป็น 2 ออร์เดอร์</p>
            <ul className="mt-2 list-disc pl-5">{timed.map((i) => <li key={i.menuItemId}>{i.name} เฉพาะ {saleTimesText(i.saleTimes ?? [])}</li>)}</ul>
          </div>
          <section className="rounded-[var(--brand-radius)] border border-stone-200 bg-white p-4 text-stone-900"><CartLines cart={cart} onAction={dispatch} /></section>
        </main>
      ) : step === "details" && count > 0 && open ? (
        <DetailsForm menu={{ ...menu, slots: fitting }} timed={timed} modes={modes} mode={mode} onMode={setMode} cart={cart} onCart={dispatch} totals={totals} food={food} sending={sending}
          onBack={() => setStep("menu")}
          onSubmit={async (details) => {
            const result = await place(mode, details);
            if (result.ok && result.token) router.replace(`/order/r/${result.token}`);
            if (!result.ok && result.stale) reload();
            return result;
          }} />
      ) : (
        <>
          <header className="sticky top-0 z-10 bg-[var(--brand-bg)] px-4 pt-3">
            <div className="mx-auto max-w-2xl">
              {modes.length > 1 && <div className="pb-1"><ModePicker modes={modes} value={mode} onChange={setMode} /></div>}
              <Tabs<string | null> tone="themed" label="หมวดเมนู" value={category} onChange={setCategory}
                options={[{ value: null, label: "ทั้งหมด" }, ...menu.categories.filter((c) => used.has(c.id)).map((c) => ({ value: c.id, label: c.name }))]} />
            </div>
          </header>
          <main className="mx-auto max-w-2xl px-4 pt-3">
            {!open && (
              <p role="status" className="mb-3 rounded-[var(--brand-radius)] border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                {modes.length === 0 ? "ร้านยังไม่เปิดรับสั่งล่วงหน้า ดูเมนูได้ แล้วสั่งกับร้านโดยตรง" : "ตอนนี้ไม่มีเวลาที่สั่งได้ ลองเข้ามาใหม่ภายหลัง หรือติดต่อร้านโดยตรง"}
              </p>
            )}
            {mode === "delivery" && open && <DeliveryTerms menu={menu} />}
            {menu.items.length === 0 ? <EmptyState title="ร้านยังไม่ได้ใส่เมนู" /> : (
              <MenuList<CustomerMenuItem & { source: PreorderMenuItem }>
                items={shown.filter((i) => !i.source.soldOut)} soldOut={shown.filter((i) => i.source.soldOut)}
                inCart={inCart} canOrder={open} onAdd={(i) => add(i.source)} />
            )}
          </main>
          {count > 0 && (
            <div className="fixed inset-x-0 bottom-0 bg-[var(--brand-bg)] px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <button type="button" onClick={() => { setStep("details"); window.scrollTo(0, 0); }}
                className="mx-auto flex h-14 w-full max-w-2xl items-center justify-between rounded-[var(--brand-radius)] bg-[var(--brand-primary)] px-5 text-lg font-medium text-[var(--brand-primary-fg)]">
                <span>เลือกเวลาและสั่ง ({count})</span>
                <span className="tabular-nums">{thb(food)}</span>
              </button>
            </div>
          )}
        </>
      )}

      {picking && (
        <ModifierDialog key={picking.menuItemId} open size="lg" itemName={picking.name} basePrice={priceFor(pricesOf(picking), channel)}
          groups={groupsFor(picking.modifierGroupIds, groups)} onConfirm={(mods) => add(picking, mods)} onClose={() => setPicking(null)} />
      )}
    </div>
  );
}

function DeliveryTerms({ menu }: { menu: PreorderMenu }) {
  const terms = [
    menu.deliveryFee > 0 ? `ค่าส่ง ${thb(menu.deliveryFee)}` : "ส่งฟรี",
    menu.deliveryMin > 0 && `ขั้นต่ำ ${thb(menu.deliveryMin)}`,
    menu.deliveryArea,
  ].filter(Boolean);
  return <p className="pb-1 text-sm opacity-80">{terms.join(" · ")}</p>;
}
