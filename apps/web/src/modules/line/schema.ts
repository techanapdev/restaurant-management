import { z } from "zod";
import { Id } from "@/lib/schemas";
import type { PostKind, SetupCheck } from "@rm/platform/line";
import { GENDERS } from "@rm/platform/segment";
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
const today = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
/** What a member may tell the shop about themselves; all optional, null clears. */
export const ProfileBody = z.object({
  idToken: IdToken,
  /** The notice they were shown on the form; it covers these fields. */
  privacyNoticeVersion: z.string().regex(/^[A-Za-z0-9._-]{1,20}$/),
  birthday: z.iso.date().refine((d) => d >= "1900-01-01" && d <= today(), "วันเกิดไม่ถูกต้อง").nullable(),
  gender: z.enum(GENDERS).nullable(),
  email: z.string().trim().toLowerCase().pipe(z.email("อีเมลไม่ถูกต้อง").max(254)).nullable(),
});
export type ProfileBody = z.input<typeof ProfileBody>;
export type MemberProfile = Pick<z.output<typeof ProfileBody>, "birthday" | "gender" | "email">;
/** News by email, apart from LINE. Turning it on sends a confirmation link to the address in the profile. */
export const EmailNewsBody = z.discriminatedUnion("on", [
  z.object({ idToken: IdToken, on: z.literal(true), privacyNoticeVersion: ProfileBody.shape.privacyNoticeVersion }),
  z.object({ idToken: IdToken, on: z.literal(false) }),
]);
export type EmailNewsBody = z.infer<typeof EmailNewsBody>;
export const ConsentBody = z.object({ idToken: IdToken, marketing: z.boolean() });

/** `requestId` is made once per tap on "swap", so a retry never takes points twice. */
export const RedeemBody = z.object({ idToken: IdToken, rewardId: Id, requestId: Id });
export type RedeemBody = z.infer<typeof RedeemBody>;
export const SaveCodeBody = z.object({ idToken: IdToken, code: z.string().trim().min(1, "ใส่โค้ด").max(30) });
/** A code to show at the counter: for the member alone, or with one of their coupons. */
export const ScanCodeBody = z.object({ idToken: IdToken, coupon: z.string().trim().min(1).max(30).optional() });
export interface ScanCode { code: string; /** Seconds it still works. */ expiresIn: number }
export const AttachBookingBody = z.object({ idToken: IdToken, token: Id });
export const BookingParams = z.object({ tenantId: Id, bookingId: Id });

export const LineSettingsBody = z.object({
  channelId: z.string().trim().regex(/^\d{6,20}$/, "Channel ID เป็นตัวเลขเท่านั้น").nullable(),
  liffId: z.string().trim().regex(/^\d{6,20}-[A-Za-z0-9]{8}$/, "เช่น 1234567890-AbCdEfGh").nullable(),
});
export type LineSettingsBody = z.infer<typeof LineSettingsBody>;
export const LineTokenBody = z.object({ token: z.string().trim().min(50).max(400).nullable() });

/** Points of the made-up member in "มุมมองลูกค้า". */
export const SAMPLE_POINTS = 100;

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
  coverUrl: string | null;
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
  /** Null: they have not filled anything in. */
  profile: MemberProfile | null;
  /** News by email: `pending` until the link in the email is pressed, `stopped` when the address can't be sent to. Null: not offered. */
  emailNews: "off" | "pending" | "on" | "stopped" | null;
  /** Null while the referral program is off. */
  referralCode: string | null;
  coupons: MemberCoupon[];
  /** Null while the shop has no levels. */
  tier: TierCard | null;
  /** Newest first, up to 30. */
  history: Array<{ id: string; at: string; points: number; kind: "earn" | "redeem" | "adjust"; note: string | null }>;
  rewards: MemberReward[];
  /** Codes anyone may use, that the shop shows its members. */
  promotions: Array<Offer & Locked & { id: string; /** Null while locked. */ code: string | null; description: string | null; endsAt: string | null; imageUrl: string | null; saved: boolean }>;
  posts: Array<{ id: string; kind: PostKind; title: string; body: string | null; at: string; endsAt: string | null; imageUrl: string | null; price: number | null }>;
  /** Coming bookings made from this page. */
  bookings: Array<{ id: string; branch: string; startsAt: string; party: number }>;
  /** Branches that take online bookings. */
  branches: Array<{ id: string; name: string }>;
  /** Branches that take orders ahead from their own link. */
  orderBranches: Array<{ id: string; name: string; delivery: boolean }>;
}
/** For a level and above; `locked` for a member who is not there yet. */
interface Locked { minTier: string | null; locked: boolean }
export interface TierCard {
  /** Null: under the lowest level. */
  name: string | null;
  /** Baht paid in the last 12 months. */
  spend: number;
  /** Null at the top. */
  next: { name: string; missing: number } | null;
  /** Lowest first. */
  levels: Array<{ name: string; minSpend: number; multiplier: number; perks: string | null; birthday: string | null }>;
}
/** A coupon for points. `left` null: no limit. */
export type MemberReward = Offer & Locked & { id: string; points: number; left: number | null; endsAt: string | null; imageUrl: string | null };

/** The member after a change, and anything that was refused along the way. */
export interface MemberUpdate { member: LineMember; problem: string | null }

export interface LineSettings {
  channelId: string | null;
  liffId: string | null;
  /** When the messaging token was set; the token itself is never read back. */
  tokenSetAt: string | null;
}

/** The owner's check of the shop's LINE. The token and LINE's ids for people never come back. */
export interface LineSetupStatus {
  checks: SetupCheck[];
  ready: { members: boolean; messages: boolean; bot: boolean };
  /** The OA the token speaks for; null without a working token. */
  oa: { name: string; basicId: string | null; pictureUrl: string | null; addFriendUrl: string | null } | null;
  webhookUrl: string;
  /** The member page in LINE; null without a LIFF app. */
  memberUrl: string | null;
}

/** How sending something to members, on LINE or by email, is going. */
export interface SendStatus {
  connected: boolean;
  eligible: number;
  waiting: number;
  sent: number;
  failed: number;
  skipped: number;
  /** Email only: came back as undeliverable after it was sent. */
  bounced?: number;
  lastSentAt: string | null;
}

export type { SendRound } from "@/lib/line/deliver";
