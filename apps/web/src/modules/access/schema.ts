import { z } from "zod";
import { Id } from "@/lib/schemas";
import { invitationPath } from "./invitation-path";
export { invitationPath };

export const InvitationParams = z.object({ token: z.uuid() });
export const AcceptInvitationBody = z.object({
  /** The owner lets the setup team work in the shop for 30 days. */
  setupConsent: z.boolean(),
});
export type AcceptInvitationBody = z.infer<typeof AcceptInvitationBody>;

export const TenantParams = z.object({ tenantId: Id });
export const GrantParams = z.object({ grantId: Id });

export const BUSINESS_TYPES = ["cafe", "made_to_order", "shabu", "other"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];
/** A shop-type template (stored in the database, applied when the shop is created). */
export interface ShopTemplate {
  businessType: BusinessType;
  name: string;
  description: string;
  categories: string[];
  stations: string[];
}

export const CreateShopBody = z.object({
  name: z.string().trim().min(1).max(80),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{2,39}$/, "ใช้ a-z 0-9 และ - ยาว 3-40 ตัว"),
  planKey: z.string().min(1).max(40),
  ownerEmail: z.email().max(200),
  businessType: z.enum(BUSINESS_TYPES),
  firstBranchName: z.string().trim().min(1).max(80),
  /** Selling for a partner; omitted when selling as our own staff. */
  partnerId: Id.optional(),
  /** The landing-page request this shop comes from; it is closed with the shop. */
  requestId: Id.optional(),
});
export type CreateShopBody = z.infer<typeof CreateShopBody>;

export interface InvitationPreview {
  tenantName: string;
  roleKey: string;
  roleName: string;
  branchName: string | null;
  email: string;
  expiresAt: string;
  status: "open" | "accepted" | "expired";
  setupTeam: { name: string; organisation: string; days: number } | null;
}

export interface AcceptedInvitation {
  tenantId: string;
  supportGrantId: string | null;
}

export interface SupportAccess {
  id: string;
  userName: string;
  organisation: string;
  roleName: string;
  reason: string;
  startsAt: string;
  expiresAt: string;
  revokedAt: string | null;
  active: boolean;
  renewable: boolean;
  viaConsent: boolean;
  /** Changes logged under this access. */
  changes: number;
}

export interface SetupShop {
  tenantId: string;
  tenantName: string;
  status: string;
  businessType: BusinessType;
  ownerEmail: string;
  /** Present until the owner accepts, so the link can be sent again. */
  invitationToken: string | null;
  invitationStatus: "open" | "accepted" | "expired";
  /** When my access from the owner's consent ends; null when I have none. */
  accessUntil: string | null;
}

export interface CreatedShop {
  tenantId: string;
  invitationToken: string;
}

