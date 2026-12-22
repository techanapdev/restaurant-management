import { z } from "zod";
import { Id } from "@/lib/schemas";

export const TenantParams = z.object({ tenantId: Id });
/** A LINE Login ID token (JWT) from the shop's LIFF app. */
export const LineLoginBody = z.object({ idToken: z.string().min(20).max(4096).regex(/^[\w-]+\.[\w-]+\.[\w-]+$/) });

export interface Customer {
  id: string;
  displayName: string | null;
  pictureUrl: string | null;
  viaLine: boolean;
  phone: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
}
