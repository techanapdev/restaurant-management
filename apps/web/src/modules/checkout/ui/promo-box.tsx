"use client";
import { useEffect, useState } from "react";
import { Button, Icon } from "@/components/ui";
import { thb } from "@/lib/format";
import { fetchMemberCoupons, fetchReferralCode } from "@/modules/promotions/api-client";
import { describeDiscount, type MemberCoupon } from "@/modules/promotions/constants";
import type { Bill } from "../schema";

export interface PromoBoxProps {
  bill: Bill;
  locked: boolean;
  busy: boolean;
  /** The brand runs a referral program: show the member's code to share. */
  referrals: boolean;
  /** A code the customers entered from the QR page. */
  customerCode: string | null;
  /** Resolves true when the code was applied. */
  onApply: (code: string) => Promise<boolean>;
  onRemove: () => void;
}

/**
 * The promotion on the bill: type a code (promotion, coupon or a friend's
 * referral code), tap one of the member's coupons, or take it off. The database
 * checks every rule; its message is shown as the error.
 */
export function PromoBox({ bill, locked, busy, referrals, customerCode, onApply, onRemove }: PromoBoxProps) {
  const promo = bill.promotion;
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-stone-700">โปรโมชัน</p>
      {promo ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-2 ring-1 ring-emerald-200">
          <span className="text-sm">
            <Icon name="check-circle" size={16} className="mr-1 inline text-emerald-600" />
            {promo.name}
            <span className="text-stone-500"> · {promo.referral ? "โค้ดชวนเพื่อน" : promo.code}</span>
            <span className="ml-1 font-medium tabular-nums">−{thb(promo.amount)}</span>
            {promo.amount === 0 && <span className="block text-xs text-amber-700">ยอดยังไม่ถึงขั้นต่ำ ยังไม่ลด</span>}
          </span>
          {!locked && <Button size="sm" variant="ghost" disabled={busy} onClick={onRemove}>เอาออก</Button>}
        </div>
      ) : (
        !locked && (
          <>
            {customerCode && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-300 bg-brand-50 p-2 text-sm">
                <span>ลูกค้าใส่โค้ด <span className="font-mono font-semibold tracking-wider">{customerCode}</span> จากมือถือ</span>
                <Button size="sm" disabled={busy} onClick={() => void onApply(customerCode)}>ใช้โค้ดนี้</Button>
              </div>
            )}
            <CodeForm busy={busy} onApply={onApply} />
          </>
        )
      )}
      {bill.member && !locked && !promo && <MemberCoupons customerId={bill.member.id} busy={busy} onApply={onApply} />}
      {bill.member && referrals && <ReferralCode customerId={bill.member.id} />}
    </div>
  );
}

function CodeForm({ busy, onApply }: { busy: boolean; onApply: (code: string) => Promise<boolean> }) {
  const [code, setCode] = useState("");
  const clean = code.replace(/\s/g, "").toUpperCase();
  return (
    <form className="flex items-end gap-2"
      onSubmit={async (e) => { e.preventDefault(); if (clean && (await onApply(clean))) setCode(""); }}>
      <label className="min-w-0 flex-1 text-sm text-stone-600">โค้ดส่วนลด คูปอง หรือโค้ดชวนเพื่อน
        <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={24} autoCapitalize="characters"
          autoComplete="off" spellCheck={false} placeholder="เช่น SAVE50"
          className="mt-1 block h-11 w-full rounded-lg border border-stone-300 bg-white px-3 uppercase tracking-wide" />
      </label>
      <Button type="submit" disabled={busy || clean.length < 4}>ใช้โค้ด</Button>
    </form>
  );
}

type Load<T> = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; data: T };

/** The member's unused coupons, one tap to apply. Shows nothing when they have none. */
function MemberCoupons({ customerId, busy, onApply }: { customerId: string; busy: boolean; onApply: (code: string) => Promise<boolean> }) {
  const [state, setState] = useState<Load<MemberCoupon[]>>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    fetchMemberCoupons(customerId, ctrl.signal)
      .then((data) => setState({ kind: "ready", data }))
      .catch(() => { if (!ctrl.signal.aborted) setState({ kind: "failed" }); });
    return () => ctrl.abort();
  }, [customerId, attempt]);

  if (state.kind === "loading") return <p className="text-xs text-stone-500" aria-busy="true">กำลังดูคูปองของสมาชิก…</p>;
  if (state.kind === "failed") {
    return (
      <p className="text-xs text-red-700">
        โหลดคูปองของสมาชิกไม่ได้{" "}
        <button type="button" className="font-medium underline" onClick={() => { setState({ kind: "loading" }); setAttempt((n) => n + 1); }}>ลองใหม่</button>
      </p>
    );
  }
  if (state.data.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-stone-500">คูปองของสมาชิก</p>
      <div className="flex flex-wrap gap-2">
        {state.data.map((c) => (
          <button key={c.code} type="button" disabled={busy} onClick={() => void onApply(c.code)}
            className="rounded-lg border border-dashed border-brand-400 bg-brand-50 px-3 py-2 text-left text-sm hover:bg-brand-100 disabled:opacity-50 pointer-coarse:py-2.5">
            <span className="block font-medium text-brand-900">{c.promotion}</span>
            <span className="block text-xs text-stone-600">
              {describeDiscount(c)}{c.minSubtotal > 0 && ` · ขั้นต่ำ ${thb(c.minSubtotal)}`}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** The member's own code to give friends; made on first tap. */
function ReferralCode({ customerId }: { customerId: string }) {
  const [state, setState] = useState<{ kind: "idle" | "loading" } | { kind: "failed"; message: string } | { kind: "ready"; code: string }>({ kind: "idle" });
  const [copied, setCopied] = useState(false);

  async function load() {
    setState({ kind: "loading" });
    try {
      setState({ kind: "ready", code: (await fetchReferralCode(customerId)).code });
    } catch (err) {
      setState({ kind: "failed", message: err instanceof Error ? err.message : "ดูโค้ดไม่สำเร็จ" });
    }
  }

  if (state.kind === "ready") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-2 text-sm ring-1 ring-stone-200">
        <span>โค้ดชวนเพื่อนของสมาชิก <span className="font-mono text-base font-semibold tracking-wider">{state.code}</span></span>
        <Button size="sm" variant="ghost" onClick={async () => {
          await navigator.clipboard?.writeText(state.code).catch(() => undefined);
          setCopied(true);
        }}>{copied ? "คัดลอกแล้ว" : "คัดลอก"}</Button>
      </div>
    );
  }
  return (
    <div className="text-sm">
      <button type="button" disabled={state.kind === "loading"} onClick={() => void load()}
        className="font-medium text-brand-800 underline-offset-2 hover:underline disabled:opacity-60">
        {state.kind === "loading" ? "กำลังเปิดโค้ด…" : "ดูโค้ดชวนเพื่อนของสมาชิก"}
      </button>
      {state.kind === "failed" && <p role="alert" className="mt-1 text-xs text-red-700">{state.message}</p>}
    </div>
  );
}
