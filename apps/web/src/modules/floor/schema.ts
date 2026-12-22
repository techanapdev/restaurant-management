import { z } from "zod";
import { Id } from "@/lib/schemas";

const Guests = z.number().int().min(0).max(100);

export const OpenSessionBody = z
  .object({
    tableIds: z.array(Id).min(1).max(12),
    guestsAdult: Guests,
    guestsChild: Guests.default(0),
    buffetPackageId: Id.nullish(),
  })
  .refine((b) => b.guestsAdult + b.guestsChild > 0, { message: "ต้องมีลูกค้าอย่างน้อย 1 คน", path: ["guestsAdult"] });
export type OpenSessionBody = z.input<typeof OpenSessionBody>;

export const UpdateGuestsBody = z
  .object({ guestsAdult: Guests, guestsChild: Guests })
  .refine((b) => b.guestsAdult + b.guestsChild > 0, { message: "ต้องมีลูกค้าอย่างน้อย 1 คน", path: ["guestsAdult"] });
export type UpdateGuestsBody = z.infer<typeof UpdateGuestsBody>;

export const AddTableBody = z.object({ tableId: Id });
export const MergeBody = z.object({ sourceSessionId: Id });
export const SessionParams = z.object({ sessionId: Id });
export const TableParams = z.object({ tableId: Id });

export interface FloorTable {
  id: string;
  label: string;
  zone: string | null;
  seats: number;
  qrToken: string;
  sessionId: string | null;
}

export interface FloorSession {
  id: string;
  label: string;
  status: "open" | "billing" | "closed";
  guestsAdult: number;
  guestsChild: number;
  openedAt: string;
  dueAt: string | null;
  buffetPackageId: string | null;
  buffetName: string | null;
  tableIds: string[];
  itemCount: number;
  readyCount: number;
  /** Baht, before service charge and VAT. */
  amount: number;
}

export interface BuffetPackage {
  id: string;
  name: string;
  priceAdult: number;
  priceChild: number;
  durationMinutes: number | null;
}

export interface Floor {
  branchName: string;
  tables: FloorTable[];
  sessions: FloorSession[];
  buffetPackages: BuffetPackage[];
}
