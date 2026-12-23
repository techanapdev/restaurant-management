"use client";
import { useRef } from "react";
import { resolveTheme } from "@rm/platform/tenancy";
import { useToast } from "@/components/ui";
import { PREVIEW_MESSAGE, refuseInPreview } from "@/lib/preview";
import type { Liff } from "./lib/liff-sdk";
import type { LiffShop, LineMember } from "./schema";
import { InviteFriends } from "./ui/invite-friends";
import { MemberHome } from "./ui/member-home";
import { MemberShell } from "./ui/member-shell";

/** The member page with a made-up member: real rewards, codes and news, and nothing that can change. */
export function MemberPreview({ tenantId, shop, member, bookingBase }: {
  tenantId: string;
  shop: LiffShop;
  member: LineMember;
  /** Path before a branch's id; its booking preview is under it. */
  bookingBase: string;
}) {
  const toast = useToast();
  const noLiff = useRef<Liff | null>(null);
  const change = async () => {
    toast.info("ตัวอย่างเท่านั้น", PREVIEW_MESSAGE);
    return false;
  };
  return (
    <MemberShell shop={shop}>
      <MemberHome tenantId={tenantId} shop={shop} member={member} busy={false} error={null} clearError={() => {}} change={change} ask={refuseInPreview}
        bookingHref={(branchId) => `${bookingBase}/${branchId}/customer-view/booking`}>
        {shop.invite && member.referralCode && (
          <InviteFriends shop={shop} offer={shop.invite} code={member.referralCode} color={resolveTheme(shop.theme).primary} canShare={false} liff={noLiff} />
        )}
      </MemberHome>
    </MemberShell>
  );
}
