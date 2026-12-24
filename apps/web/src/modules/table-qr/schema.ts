// Ordering QR per branch: which kind it uses, a visit's code, and first orders waiting for staff.
import { z } from "zod";
import { Id } from "@/lib/schemas";

export { BranchParams } from "@/lib/schemas";
export const SessionParams = z.object({ sessionId: Id });
export const RequestParams = z.object({ requestId: Id });

/** table: the sticker on each table. session: a new code each time a table is opened. */
export type QrMode = "table" | "session";

export const QrSettingsBody = z.object({
  enabled: z.boolean(),
  mode: z.enum(["table", "session"]),
  /** mode session: print the code as soon as the table is opened. */
  autoPrint: z.boolean(),
  /** mode table: a visit's first order waits until staff accept it. */
  confirmFirst: z.boolean(),
});
export type QrSettingsBody = z.infer<typeof QrSettingsBody>;

/** A table and its permanent code. */
export interface StickerTable {
  id: string;
  label: string;
  zone: string | null;
  qrToken: string;
}

export interface BranchQr {
  settings: QrSettingsBody;
  /** The branch has a receipt printer and a print bridge. */
  canPrint: boolean;
  tables: StickerTable[];
}

/** What the floor plan shows for one party. */
export interface SessionQr {
  enabled: boolean;
  mode: QrMode;
  /** mode session: the visit's code. */
  token: string | null;
  canPrint: boolean;
}

export const DecideOrderBody = z.object({
  accept: z.boolean(),
  /** Shown to the customer when refused. */
  reason: z.string().trim().max(120).nullish(),
});
export type DecideOrderBody = z.infer<typeof DecideOrderBody>;

/** A QR order nobody has accepted yet: not in the kitchen, not on the bill. */
export interface WaitingOrder {
  id: string;
  sessionId: string;
  /** The party's tables, e.g. "A1+A2". */
  label: string;
  note: string | null;
  createdAt: string;
  items: Array<{ id: string; name: string; qty: number; note: string | null; unitPrice: number }>;
}
