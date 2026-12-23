import { z } from "zod";
import { Id } from "@/lib/schemas";
import { SUPPORT_ROLES } from "./constants";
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
export const SupportRequestParams = z.object({ requestId: Id });

const Days = z.number().int().min(1).max(30);
const Reason = z.string().trim().min(1, "ใส่เหตุผล").max(300);
/** The owner lets someone on the setup team in. */
export const GrantSupportBody = z.object({ userId: Id, roleKey: z.enum(SUPPORT_ROLES), days: Days, reason: Reason });
export type GrantSupportBody = z.infer<typeof GrantSupportBody>;
/** Extending an access; 30 days when not said. */
export const RenewQuery = z.object({ days: z.coerce.number().int().min(1).max(30).default(30) });
/** Someone on the setup team asks for the same. */
export const AskSupportBody = GrantSupportBody.omit({ userId: true });
export type AskSupportBody = z.infer<typeof AskSupportBody>;
/** The owner's answer; `days` replaces what was asked for. */
export const DecideSupportBody = z.object({ approve: z.boolean(), days: Days.optional() });
export type DecideSupportBody = z.infer<typeof DecideSupportBody>;

/** A new owner link; `email` corrects the address. */
export const ReissueInvitationBody = z.object({ email: z.email("อีเมลไม่ถูกต้อง").max(200).optional() });
export type ReissueInvitationBody = z.infer<typeof ReissueInvitationBody>;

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

/** A shop being prepared from an accepted request. Only the name is required: the rest can wait. */
export const ShopDraftBody = z.object({
  name: CreateShopBody.shape.name,
  slug: CreateShopBody.shape.slug.or(z.literal("")),
  planKey: CreateShopBody.shape.planKey,
  ownerEmail: CreateShopBody.shape.ownerEmail.or(z.literal("")),
  businessType: CreateShopBody.shape.businessType.optional(),
  firstBranchName: CreateShopBody.shape.firstBranchName,
});
export type ShopDraftBody = z.infer<typeof ShopDraftBody>;

export interface ShopDraft {
  requestId: string;
  name: string;
  slug: string;
  planKey?: string;
  businessType: BusinessType | null;
  ownerEmail: string | null;
  firstBranchName: string;
  branchCount: number | null;
  updatedAt: string;
  /** Who accepted the request. */
  assignee: string | null;
}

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

/** Whom the owner can let in, and who is asking. */
export interface SupportOptions {
  organisation: string;
  people: Array<{ userId: string; name: string }>;
  requests: Array<{ id: string; name: string; roleName: string; days: number; reason: string; createdAt: string }>;
}

export interface ReissuedInvitation {
  token: string;
  email: string;
  expiresAt: string;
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
  /** When the owner's link stops working; null once accepted. */
  invitationExpiresAt: string | null;
  /** I may make the owner a new link. */
  canReissue: boolean;
  partnerName: string | null;
  /** My last request to the owner for access. */
  accessRequest: "pending" | "approved" | "declined" | "cancelled" | null;
}

export interface CreatedShop {
  tenantId: string;
  invitationToken: string;
}

