import { z } from "zod";
import { Id } from "@/lib/schemas";

export const TenantParams = z.object({ tenantId: Id });
/** A LINE Login ID token (JWT) from the shop's LIFF app. */
export const LineLoginBody = z.object({ idToken: z.string().min(20).max(4096).regex(/^[\w-]+\.[\w-]+\.[\w-]+$/) });

export const CustomerParams = z.object({ customerId: Id });

/**
 * Find a member by phone; with a name, add them if not found. Adding needs the
 * version of the privacy notice the customer was shown and agreed to (the
 * database refuses a sign-up without it); marketing consent is optional.
 * Sent in a body, never a URL.
 */
export const MemberLookupBody = z.object({
  phone: z.string().trim().min(9).max(20),
  name: z.string().trim().min(1).max(100).optional(),
  privacyNoticeVersion: z.string().regex(/^[A-Za-z0-9._-]{1,20}$/).optional(),
  marketingConsent: z.boolean().optional(),
});
export type MemberLookupBody = z.infer<typeof MemberLookupBody>;

export const AdjustPointsBody = z.object({
  delta: z.number().int().min(-1_000_000).max(1_000_000).refine((n) => n !== 0, "ใส่จำนวนแต้ม"),
  note: z.string().trim().min(1).max(200),
});
export type AdjustPointsBody = z.infer<typeof AdjustPointsBody>;

export interface Member { id: string; name: string | null; phone: string; points: number }

export interface Customer {
  id: string;
  displayName: string | null;
  pictureUrl: string | null;
  viaLine: boolean;
  phone: string | null;
  points: number;
  firstSeenAt: string;
  lastSeenAt: string;
  /** When they agreed to the shop keeping their data for points (null: not asked yet). */
  privacyConsentedAt: string | null;
  marketingConsentAt: string | null;
}

/** One member's data for a copy-of-my-data request (shape set by export_member()). */
export interface MemberExport {
  exportedAt: string;
  shop: { name: string; legalName: string | null };
  member: { id: string; name: string | null; phone: string | null; points: number; [k: string]: unknown };
  consent: { privacyNoticeVersion: string | null; privacyConsentedAt: string | null; marketingConsentAt: string | null };
  pointsLedger: unknown[];
  bills: unknown[];
}

export interface MemberErased { billsUnlinked: number; ledgerRowsRemoved: number }

/** A shop's public privacy notice page: /privacy/:tenantSlug. */
export const PrivacyPageParams = z.object({ tenantSlug: z.string().regex(/^[a-z0-9][a-z0-9-]{2,39}$/) });
