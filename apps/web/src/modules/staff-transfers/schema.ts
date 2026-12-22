import { z } from "zod";
import type { TransferKind, TransferStatus } from "@rm/platform/staff-transfers";
import { Id } from "@/lib/schemas";

export type { TransferKind, TransferStatus };

export const TenantParams = z.object({ tenantId: Id });
export const RequestParams = z.object({ tenantId: Id, requestId: Id });

const IsoDate = z.iso.date();

/** Move someone for good, or lend them from the first to the last day (inclusive). */
export const RequestTransferBody = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("permanent"),
    userId: Id,
    fromBranchId: Id,
    toBranchId: Id,
    note: z.string().trim().max(500).optional(),
  }),
  z.object({
    kind: z.literal("loan"),
    userId: Id,
    fromBranchId: Id,
    toBranchId: Id,
    startsOn: IsoDate,
    endsOn: IsoDate,
    note: z.string().trim().max(500).optional(),
  }),
]);
export type RequestTransferBody = z.infer<typeof RequestTransferBody>;

export const DecideTransferBody = z.object({
  approve: z.boolean(),
  note: z.string().trim().max(500).optional(),
});
export type DecideTransferBody = z.infer<typeof DecideTransferBody>;

export interface StaffTransfer {
  id: string;
  kind: TransferKind;
  status: TransferStatus;
  userId: string;
  userName: string;
  roleName: string;
  fromBranchId: string;
  fromBranchName: string;
  toBranchId: string;
  toBranchName: string;
  /** Loans only (ISO dates, inclusive). */
  startsOn: string | null;
  endsOn: string | null;
  note: string | null;
  decisionNote: string | null;
  requestedByName: string;
  requestedAt: string;
  decidedByName: string | null;
  decidedAt: string | null;
  /** I manage the receiving branch and it is still pending. */
  canDecide: boolean;
  /** I asked and it is still pending. */
  canCancel: boolean;
}

export interface TransferCandidate {
  userId: string;
  name: string;
  roleName: string;
  /** Signs in with a PIN on this branch's devices only: can move, not be lent. */
  pinOnly: boolean;
  /** Already has a request waiting. */
  pending: boolean;
}

export interface TransferOptions {
  /** Branches I can send staff from, with the staff I outrank there. */
  fromBranches: Array<{ id: string; name: string; staff: TransferCandidate[] }>;
  /** Every open branch of the shop. */
  branches: Array<{ id: string; name: string }>;
}

export interface StaffTransfersData {
  transfers: StaffTransfer[];
  options: TransferOptions;
}
