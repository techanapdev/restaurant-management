import { z } from "zod";
import { Id } from "@/lib/schemas";
import { REQUEST_STATUSES, REQUEST_TOPICS, type RequestStatus, type RequestTopic } from "./constants";

export const RequestParams = z.object({ requestId: Id });
export const RequestStatusBody = z.object({ status: z.enum(REQUEST_STATUSES) });
export const ContactRequestBody = z.object({ topic: z.enum(REQUEST_TOPICS), message: z.string().trim().max(1000, "ไม่เกิน 1,000 ตัวอักษร").optional() });
export type ContactRequestBody = z.infer<typeof ContactRequestBody>;

/** The list's address: anything unusable falls back to the first page of everything. */
export const RequestSearch = z.object({
  status: z.enum(REQUEST_STATUSES).optional().catch(undefined),
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export type RequestSearch = z.infer<typeof RequestSearch>;

export interface RequestRow {
  id: string;
  /** Sent from inside a shop; false = the landing page's form. */
  fromShop: boolean;
  shopName: string;
  contactName: string;
  topic: RequestTopic | null;
  status: RequestStatus;
  createdAt: string;
  partnerName: string | null;
  assignee: string | null;
}

export interface RequestPage {
  counts: Record<RequestStatus, number>;
  rows: RequestRow[];
}

export interface RequestDetail extends RequestRow {
  phone: string | null;
  email: string | null;
  branchCount: number | null;
  planName: string | null;
  message: string | null;
  updatedAt: string;
  /** Assigned to the person looking. */
  mine: boolean;
  openedTenantId: string | null;
  openedTenantName: string | null;
}
