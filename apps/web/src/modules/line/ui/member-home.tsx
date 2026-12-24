"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { PRIVACY_NOTICE_VERSION } from "@rm/platform/privacy";
import { menuTab, type MenuButton } from "@rm/platform/line";
import { Button, Icon, Tabs, useToast } from "@/components/ui";
import { bookingPath, clearPendingBooking, pendingBooking } from "@/lib/line/member-booking";
import { num } from "@/lib/format";
import * as lineApi from "../api-client";
import { offerText } from "../lib/offer";
import type { LiffShop, LineMember, MemberUpdate } from "../schema";
import { Bookings } from "./bookings";
import { MemberQr } from "./member-qr";
import { ProfileForm } from "./profile-form";
import { Rewards } from "./rewards";
import { ShopNews } from "./shop-news";
import { TierStatus } from "./tier-status";
import { Wallet } from "./wallet";


/** Points on top; coupons, rewards, news and bookings in tabs. */
export function MemberHome({ tenantId, shop, member, busy, error, clearError, change, ask, bookingHref = (branchId) => bookingPath(branchId, tenantId), children }: {
  tenantId: string;
  shop: Pick<LiffShop, "name" | "legalName" | "slug">;
  member: LineMember;
  busy: boolean;
  error: string | null;
  clearError: () => void;
  change: (run: (idToken: string) => Promise<MemberUpdate>) => Promise<boolean>;
  ask: <T>(run: (idToken: string) => Promise<T>) => Promise<T>;
  /** Where booking at a branch opens. */
  bookingHref?: (branchId: string) => string;
  /** Under the wallet: inviting friends. */
  children?: React.ReactNode;
}) {
  const toast = useToast();
  const [tab, setTab] = useState<MenuButton>(() => (typeof window === "undefined" ? null : menuTab(window.location.search)) ?? "wallet");
  /** The QR on screen: for the member alone (`coupon` null) or with a coupon. */
  const [qr, setQr] = useState<{ coupon: LineMember["coupons"][number] | null } | null>(null);
  const [editing, setEditing] = useState(false);
  const couponCode = qr?.coupon?.code;
  const loadQr = useCallback(() => ask((t) => lineApi.newScanCode(tenantId, t, couponCode)), [ask, tenantId, couponCode]);
  const canOrder = member.orderBranches.length > 0;
  const canBook = member.branches.length > 0 || member.bookings.length > 0 || canOrder;

  async function run(done: string, act: (idToken: string) => Promise<MemberUpdate>) {
    const ok = await change(act);
    if (ok) toast.success(done);
    return ok;
  }

  // Back from the booking page: add the new booking to this member, once.
  const attached = useRef(false);
  useEffect(() => {
    const token = pendingBooking();
    if (!token || attached.current) return;
    attached.current = true;
    void change((t) => lineApi.attachBooking(tenantId, t, token)).then((ok) => {
      if (!ok) return; // still in storage: the next visit tries again
      clearPendingBooking();
      setTab("booking");
      toast.success("จองโต๊ะแล้ว");
    });
  }, [change, tenantId, toast]);

  return (
    <>
      <section className="space-y-5 rounded-[var(--brand-radius)] bg-[var(--brand-primary)] p-5 text-[var(--brand-primary-fg)]">
        <div>
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 truncate">{member.name ?? "สมาชิก"}</p>
            <button type="button" onClick={() => { clearError(); setEditing(true); }} className="-my-2 min-h-11 shrink-0 text-sm underline underline-offset-2">
              {member.profile ? "ข้อมูลของฉัน" : "เพิ่มวันเกิดและอีเมล"}
            </button>
          </div>
          <p><span className="text-5xl font-semibold leading-tight tabular-nums">{num(member.points)}</span> แต้ม</p>
        </div>
        <Button size="lg" variant="secondary" className="w-full border-white" onClick={() => setQr({ coupon: null })}><Icon name="qr" size={18} />แสดง QR สมาชิก</Button>
      </section>
      {member.tier && <TierStatus tier={member.tier} />}
      {editing && (
        <ProfileForm shop={shop} profile={member.profile} emailNews={member.emailNews} busy={busy} error={error} onClose={() => { clearError(); setEditing(false); }}
          onSave={(v) => void run("บันทึกแล้ว", (idToken) => lineApi.saveProfile(tenantId, { idToken, ...v })).then((ok) => { if (ok) setEditing(false); })} />
      )}
      {qr && (
        <MemberQr load={loadQr} onClose={() => setQr(null)}
          title={qr.coupon ? offerText({ ...qr.coupon, maxDiscount: qr.coupon.maxDiscount ?? null }) : "QR สมาชิก"}
          description={qr.coupon ? `${qr.coupon.promotion} · ให้พนักงานสแกนตอนเช็กบิล` : "ให้พนักงานสแกนตอนเช็กบิล เพื่อสะสมและใช้แต้ม"} />
      )}
      <Tabs tone="themed" label="ส่วนของหน้าสมาชิก" value={tab === "booking" && !canBook ? "wallet" : tab} onChange={(t) => { clearError(); setTab(t); }} options={[
        { value: "wallet", label: "คูปอง" },
        { value: "rewards", label: "แลกแต้ม" },
        { value: "news", label: "ข่าวและโปร" },
        ...(canBook ? [{ value: "booking" as const, label: member.branches.length + member.bookings.length === 0 ? "สั่งล่วงหน้า" : canOrder ? "จองและสั่ง" : "จองโต๊ะ" }] : []),
      ]} />
      {(tab === "wallet" || (tab === "booking" && !canBook)) && (
        <>
          <Wallet coupons={member.coupons} busy={busy} onShow={(coupon) => setQr({ coupon })} onAdd={(code) => run("เก็บโค้ดแล้ว", (t) => lineApi.saveCode(tenantId, t, code))} />
          {children}
        </>
      )}
      {tab === "rewards" && (
        <Rewards member={member} busy={busy} error={error} onRedeem={async (r, requestId) => {
          const ok = await run("แลกแล้ว คูปองอยู่ในแท็บคูปอง", (idToken) => lineApi.redeem(tenantId, { idToken, rewardId: r.id, requestId }));
          if (ok) setTab("wallet");
          return ok;
        }} />
      )}
      {tab === "news" && (
        <ShopNews member={member} busy={busy} privacyHref={`/privacy/${shop.slug}`}
          onEditProfile={() => { clearError(); setEditing(true); }}
          onEmailNews={(on) => void run(on ? "ส่งลิงก์ยืนยันไปที่อีเมลแล้ว" : "เลิกรับข่าวทางอีเมลแล้ว", (idToken) =>
            lineApi.setEmailNews(tenantId, on ? { idToken, on, privacyNoticeVersion: PRIVACY_NOTICE_VERSION } : { idToken, on }))}
          onKeep={(code) => void run("เก็บโค้ดไว้ในคูปองแล้ว", (t) => lineApi.saveCode(tenantId, t, code))}
          onMarketing={(on) => void change(async (t) => ({ member: await lineApi.setConsent(tenantId, t, on), problem: null }))} />
      )}
      {tab === "booking" && canBook && (
        <Bookings bookingHref={bookingHref} member={member} busy={busy}
          onCancel={(id) => void run("ยกเลิกการจองแล้ว", (t) => lineApi.cancelBooking(tenantId, t, id))} />
      )}
    </>
  );
}
