"use client";
import { useState, type RefObject } from "react";
import { claimUrl, inviteMessage } from "@rm/platform/line";
import { Button, Icon, useToast } from "@/components/ui";
import type { Liff } from "../lib/liff-sdk";
import { offerNotes, offerText } from "../lib/offer";
import type { LiffShop, Offer } from "../schema";

/**
 * "ชวนเพื่อน": opens LINE's friend picker and sends each one a card with the
 * shop's logo, the friend's discount and a claim button carrying this member's
 * code. Where LINE can't open the picker, the link can be copied instead.
 */
export function InviteFriends({ shop, offer, code, color, canShare, liff }: {
  shop: LiffShop;
  offer: Offer;
  code: string;
  color: string;
  canShare: boolean;
  liff: RefObject<Liff | null>;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function share() {
    if (!liff.current || busy) return;
    setBusy(true);
    try {
      const card = inviteMessage({ shopName: shop.name, logoUrl: shop.logoUrl, color },
        { liffId: shop.liffId, code, offer: offerText(offer), notes: [...offerNotes(offer), "สำหรับสมาชิกใหม่ บิลแรกเท่านั้น"] });
      const result = await liff.current.shareTargetPicker([card], { isMultiple: true });
      if (result) toast.success("ส่งคำชวนแล้ว", "เมื่อเพื่อนจ่ายบิลแรก คุณจะได้คูปอง");
    } catch {
      toast.error("ส่งคำชวนไม่สำเร็จ", "ลองอีกครั้ง หรือคัดลอกลิงก์ส่งให้เพื่อนแทน");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(claimUrl(shop.liffId, code));
      toast.success("คัดลอกลิงก์แล้ว");
    } catch {
      toast.info("คัดลอกไม่ได้", `ให้เพื่อนแจ้งโค้ด ${code} ที่ร้าน`);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 text-stone-900">
      <h2 className="text-lg font-semibold">ชวนเพื่อน</h2>
      <p className="text-sm text-stone-600">เพื่อนที่เป็นสมาชิกใหม่ได้ {offerText(offer)} ในบิลแรก และคุณได้คูปองเมื่อเพื่อนจ่ายบิลนั้น</p>
      <p className="rounded-lg bg-stone-100 py-2 text-center font-mono text-lg font-semibold tracking-wider">{code}</p>
      {canShare && (
        <Button size="lg" className="w-full bg-[var(--brand-primary)]! text-[var(--brand-primary-fg)]! hover:opacity-90" loading={busy} onClick={() => void share()}>
          <Icon name="users" size={18} />ชวนเพื่อนใน LINE
        </Button>
      )}
      <Button size="lg" variant="secondary" className="w-full" onClick={() => void copy()}><Icon name="copy" size={18} />คัดลอกลิงก์ชวนเพื่อน</Button>
    </section>
  );
}
