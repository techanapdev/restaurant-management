"use client";
import { useMemo } from "react";
import { resolveTheme, themeToCssVars } from "@rm/platform/tenancy";
import { Button, ErrorNotice, Skeleton, useToast } from "@/components/ui";
import * as lineApi from "./api-client";
import { useLineMember } from "./hooks/use-line-member";
import { offerNotes, offerText } from "./lib/offer";
import type { LiffShop } from "./schema";
import { InviteFriends } from "./ui/invite-friends";
import { JoinForm } from "./ui/join-form";
import { MemberHome } from "./ui/member-home";
import { PhoneForm } from "./ui/phone-form";

/** The shop's page inside LINE: join, points and coupons, invite friends, take up an invitation. */
export function LiffScreen({ tenantId, shop }: { tenantId: string; shop: LiffShop }) {
  const { session, liff, invitedBy, dropInvite, canShare, busy, error, setError, signIn, retry, change } = useLineMember(tenantId, shop.liffId);
  const toast = useToast();
  const theme = useMemo(() => resolveTheme(shop.theme), [shop.theme]);
  const member = session.kind === "ready" ? session.member : null;
  // Their own link, or a shop whose referral program is off, is no invitation.
  const ref = shop.invite && invitedBy && invitedBy !== member?.referralCode ? invitedBy : null;

  async function claimed(run: Parameters<typeof change>[0]) {
    if (await change(run)) {
      toast.success(ref ? "รับส่วนลดแล้ว" : "บันทึกแล้ว", ref ? "แจ้งเบอร์โทรกับพนักงานตอนเช็กบิล" : undefined);
      if (ref) dropInvite();
    }
  }

  return (
    <div style={themeToCssVars(theme) as React.CSSProperties}
      className="min-h-dvh bg-[var(--brand-bg)] font-[family-name:var(--brand-font)] text-[var(--brand-fg)]">
      <main className="mx-auto max-w-md space-y-4 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-6">
        <header className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- small public logo from Storage */}
          {shop.logoUrl && <img src={shop.logoUrl} alt="" width={48} height={48} className="size-12 rounded-xl bg-white object-cover" />}
          <h1 className="text-xl font-semibold">{shop.name}</h1>
        </header>

        {ref && shop.invite && session.kind !== "failed" && (
          <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950">
            <p className="text-sm">เพื่อนชวนคุณมาเป็นสมาชิก</p>
            <p className="text-2xl font-semibold">{offerText(shop.invite)}</p>
            <p className="mt-1 text-sm">{["บิลแรกของสมาชิกใหม่", ...offerNotes(shop.invite)].join(" · ")}</p>
          </section>
        )}

        {session.kind === "loading" && (
          <div className="space-y-4" aria-busy="true" aria-label="กำลังโหลด"><Skeleton className="h-24" /><Skeleton className="h-56" /></div>
        )}
        {session.kind === "failed" && <ErrorNotice message={session.message} onRetry={retry} />}
        {session.kind === "signed-out" && (
          <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 text-stone-900">
            <p>เข้าสู่ระบบด้วย LINE เพื่อดูแต้ม คูปอง และรับส่วนลด</p>
            <Button size="lg" className="w-full bg-[#06C755]! text-black! hover:opacity-90" onClick={signIn}>เข้าสู่ระบบด้วย LINE</Button>
          </section>
        )}

        {session.kind === "ready" && !member && (
          <JoinForm shop={shop} invited={ref !== null} busy={busy} error={error}
            onJoin={(v) => void claimed((idToken) => lineApi.join(tenantId, { idToken, ...v, ref: ref ?? undefined }))} />
        )}

        {member && (
          <>
            {error && <ErrorNotice message={error} />}
            {ref ? (
              <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 text-stone-900">
                {member.hasPhone ? (
                  <Button size="lg" className="w-full" loading={busy}
                    onClick={() => void claimed((idToken) => lineApi.claim(tenantId, { idToken, ref }))}>รับส่วนลด</Button>
                ) : (
                  <PhoneForm label="รับส่วนลด" busy={busy} onSave={(phone) => void claimed((idToken) => lineApi.claim(tenantId, { idToken, ref, phone }))} />
                )}
                <Button variant="ghost" className="w-full" disabled={busy} onClick={() => { setError(null); dropInvite(); }}>ไม่ใช้คำชวนนี้</Button>
              </section>
            ) : !member.hasPhone && (
              <section className="rounded-2xl border border-stone-200 bg-white p-5 text-stone-900">
                <PhoneForm label="บันทึกเบอร์โทร" busy={busy} onSave={(phone) => void claimed((idToken) => lineApi.claim(tenantId, { idToken, phone }))} />
              </section>
            )}
            <MemberHome member={member} busy={busy}
              onMarketing={(on) => void change(async (t) => ({ member: await lineApi.setConsent(tenantId, t, on), problem: null }))} />
            {shop.invite && member.referralCode && (
              <InviteFriends shop={shop} offer={shop.invite} code={member.referralCode} color={theme.primary} canShare={canShare} liff={liff} />
            )}
          </>
        )}
        <p className="text-center text-sm opacity-70">
          <a href={`/privacy/${shop.slug}`} target="_blank" rel="noopener" className="inline-block py-2 underline underline-offset-2">ประกาศความเป็นส่วนตัว</a>
        </p>
      </main>
    </div>
  );
}
