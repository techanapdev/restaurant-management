import { z } from "zod";
import { Id } from "@/lib/schemas";

export const PartnerParams = z.object({ partnerId: Id });
export const MemberParams = z.object({ partnerId: Id, userId: Id });
export const PartnerInvitationParams = z.object({ partnerId: Id, invitationId: Id });
export const PartnerTokenParams = z.object({ token: z.uuid() });

const Name = z.string().trim().min(1, "ใส่ชื่อพาร์ตเนอร์").max(120);
export const CreatePartnerBody = z.object({ name: Name });
export type CreatePartnerBody = z.infer<typeof CreatePartnerBody>;
/** One change at a time: a new name, or suspended / active. */
export const UpdatePartnerBody = z.union([z.strictObject({ name: Name }), z.strictObject({ active: z.boolean() })]);
export type UpdatePartnerBody = z.infer<typeof UpdatePartnerBody>;
export const MemberEmailBody = z.object({ email: z.email("อีเมลไม่ถูกต้อง").max(200) });
export type MemberEmailBody = z.infer<typeof MemberEmailBody>;

export interface PartnerSummary {
  id: string;
  name: string;
  active: boolean;
  createdAt: string;
  shops: number;
  members: number;
}

export interface PartnerMember {
  userId: string;
  name: string;
  email: string;
  since: string;
  /** Shops of this partner they can work in right now. */
  shopsOpen: number;
}

export interface PartnerShop {
  id: string;
  name: string;
  slug: string;
  status: string;
  managedBy: "partner" | "platform";
  hasOwner: boolean;
  createdAt: string;
  branches: number;
}

export interface PartnerDetail {
  id: string;
  name: string;
  active: boolean;
  createdAt: string;
  members: PartnerMember[];
  invitations: Array<{ id: string; email: string; expiresAt: string; expired: boolean }>;
  shops: PartnerShop[];
}

/** The token is shown once: only its hash is stored. */
export interface PartnerInvitation {
  token: string;
  expiresAt: string;
}

export interface PartnerInvitationPreview {
  partnerName: string;
  email: string;
  expiresAt: string;
  status: "open" | "accepted" | "expired";
}
