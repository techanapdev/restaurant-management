import { z } from "zod";
import { Id } from "@/lib/schemas";

export const TenantParams = z.object({ tenantId: Id });
/** A LINE Login ID token (JWT) from the shop's LIFF app. */
export const LineLoginBody = z.object({ idToken: z.string().min(20).max(4096).regex(/^[\w-]+\.[\w-]+\.[\w-]+$/) });

export const CustomerParams = z.object({ customerId: Id });

/** Find a member by phone; with a name, add them if not found. Sent in a body, never a URL. */
export const MemberLookupBody = z.object({
  phone: z.string().trim().min(9).max(20),
  name: z.string().trim().min(1).max(100).optional(),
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
}
