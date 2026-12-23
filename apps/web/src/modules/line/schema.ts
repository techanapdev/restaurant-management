import { z } from "zod";
import { Id } from "@/lib/schemas";
import type { MemberCoupon } from "@/modules/promotions/constants";

export const TenantParams = z.object({ tenantId: Id });
export const PromotionParams = z.object({ promotionId: Id });

/** The ID token LIFF gives the page; the server has LINE verify it on every call. */
const IdToken = z.string().min(20).max(4096).regex(/^[\w-]+\.[\w-]+\.[\w-]+$/);
const Phone = z.string().trim().min(9).max(20);
const ReferralCode = z.string().trim().toUpperCase().regex(/^REF[A-Z0-9]{6}$/);

export const MeBody = z.object({ idToken: IdToken });
export const JoinBody = z.object({
  idToken: IdToken,
  /** The privacy notice they were shown and agreed to; nothing is stored before that. */
  privacyNoticeVersion: z.string().regex(/^[A-Za-z0-9._-]{1,20}$/),
  marketing: z.boolean(),
  phone: Phone.optional(),
  ref: ReferralCode.optional(),
});
export type JoinBody = z.input<typeof JoinBody>;
export const ClaimBody = z.object({ idToken: IdToken, ref: ReferralCode.optional(), phone: Phone.optional() })
  .refine((b) => b.ref || b.phone, "ใส่เบอร์โทรหรือโค้ด");
export type ClaimBody = z.input<typeof ClaimBody>;
export const ConsentBody = z.object({ idToken: IdToken, marketing: z.boolean() });

export const LineSettingsBody = z.object({
  channelId: z.string().trim().regex(/^\d{6,20}$/, "Channel ID เป็นตัวเลขเท่านั้น").nullable(),
  liffId: z.string().trim().regex(/^\d{6,20}-[A-Za-z0-9]{8}$/, "เช่น 1234567890-AbCdEfGh").nullable(),
});
export type LineSettingsBody = z.infer<typeof LineSettingsBody>;
export const LineTokenBody = z.object({ token: z.string().trim().min(50).max(400).nullable() });
export const LogoBody = z.object({ path: z.string().max(200).nullable() });

/** What a discount gives (baht or percent). */
export interface Offer {
  promotion: string;
  kind: "percent" | "amount";
  value: number;
  maxDiscount: number | null;
  minSubtotal: number;
}

/** A shop's LIFF page before anyone is known. */
export interface LiffShop {
  name: string;
  legalName: string | null;
  slug: string;
  theme: unknown;
  logoUrl: string | null;
  liffId: string;
  /** The friend's discount while the referral program is on. */
  invite: Offer | null;
}

export interface LineMember {
  name: string | null;
  points: number;
  /** Staff find them by phone; false until they add one. */
  hasPhone: boolean;
  /** News and offers. */
  marketing: boolean;
  /** Null while the referral program is off. */
  referralCode: string | null;
  coupons: MemberCoupon[];
}

/** The member after a change, and anything that was refused along the way. */
export interface MemberUpdate { member: LineMember; problem: string | null }

export interface LineSettings {
  channelId: string | null;
  liffId: string | null;
  /** When the messaging token was set; the token itself is never read back. */
  tokenSetAt: string | null;
  logoPath: string | null;
}

export interface LineCouponStatus {
  connected: boolean;
  eligible: number;
  waiting: number;
  sent: number;
  failed: number;
  skipped: number;
  lastSentAt: string | null;
}

/** One round of sending. `stopped`: nothing more can be sent until the owner fixes it. */
export interface SendRound { sent: number; failed: number; more: boolean; stopped: "token" | "quota" | null }
