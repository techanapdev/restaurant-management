import { z } from "zod";
import { Id } from "@/lib/schemas";
import type { AiChangeKind, AiChangeRow } from "@rm/restaurant";
import { SCOPES, type Scope } from "@rm/platform/oauth";
import { EVENTS, type WebhookEvent } from "./constants";

export const TenantParams = z.object({ tenantId: Id });
export const KeyParams = z.object({ keyId: Id });
export const EndpointParams = z.object({ endpointId: Id });
export const AppParams = z.object({ appId: Id });
export const ChangeParams = z.object({ changeId: Id });
export const DecideBody = z.object({ step: z.enum(["approve", "reject", "undo"]) });
export type DecideBody = z.infer<typeof DecideBody>;
export const DeliveryParams = z.object({ deliveryId: Id });

export const NewKeyBody = z.object({ name: z.string().trim().min(1, "ใส่ชื่อคีย์").max(60), branchId: Id.nullable() });
export type NewKeyBody = z.infer<typeof NewKeyBody>;
export const NewWebhookBody = z.object({ url: z.string().trim().min(10).max(500), events: z.array(z.enum(EVENTS)).min(1, "เลือกอย่างน้อย 1 เหตุการณ์"), branchId: Id.nullable() });
export type NewWebhookBody = z.infer<typeof NewWebhookBody>;
export const ActiveBody = z.object({ active: z.boolean() });

/** What an AI app asks for when it sends the owner to /oauth/authorize, in OAuth's own names. */
export const AppRequest = z.object({
  client_id: z.string().min(10).max(500),
  redirect_uri: z.string().min(1).max(1000),
  response_type: z.string().max(100).optional(),
  code_challenge: z.string().max(200).optional(),
  code_challenge_method: z.string().max(20).optional(),
  scope: z.string().max(500).optional(),
  state: z.string().max(1500).optional(),
  resource: z.string().max(500).optional(),
});
export type AppRequest = z.infer<typeof AppRequest>;
export const AllowAppBody = z.object({ branchId: Id.nullable(), request: AppRequest, /** What the owner switched on besides reading. */ allowed: z.array(z.enum(SCOPES)).max(5) });
export type AllowAppBody = z.infer<typeof AllowAppBody>;

/** GET /open/bills. `since` is by the time a bill was closed. */
export const BillsQuery = z.object({
  branch_id: Id.optional(),
  since: z.iso.datetime({ offset: true }),
  until: z.iso.datetime({ offset: true }).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type BillsQuery = z.infer<typeof BillsQuery>;

export interface ApiKey {
  id: string;
  name: string;
  /** The last characters, to tell keys apart. */
  tail: string;
  branchId: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

/** An AI app the owner let in by signing in. */
export interface AiApp {
  id: string;
  name: string;
  clientId: string;
  scopes: Scope[];
  branchId: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

/** Something an AI app asked to change: only what the owner decides on, or what was done. */
export interface AiChange {
  id: string;
  app: string;
  kind: AiChangeKind;
  rows: AiChangeRow[];
  needsOwner: boolean;
  status: "proposed" | "applied" | "rejected" | "undone" | "expired";
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
  /** Approved by the owner here, not in the AI app. */
  byOwner: boolean;
  undoneAt: string | null;
  canUndo: boolean;
}

export interface Delivery {
  id: string;
  event: WebhookEvent | "ping";
  status: "queued" | "sending" | "sent" | "failed";
  attempts: number;
  httpStatus: number | null;
  error: string | null;
  createdAt: string;
  nextAt: string;
}

export interface Webhook {
  id: string;
  url: string;
  events: WebhookEvent[];
  branchId: string | null;
  active: boolean;
  createdAt: string;
  /** Latest 10. */
  deliveries: Delivery[];
}

export interface Connections {
  apps: AiApp[];
  changes: AiChange[];
  keys: ApiKey[];
  webhooks: Webhook[];
}
