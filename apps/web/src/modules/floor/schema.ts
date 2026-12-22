import { z } from "zod";
import type { ElementKind, PlanElement, TableShape } from "@rm/restaurant";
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

/** Where a table stands on its area (cm, centre-based); `{}` when not placed. */
export interface TableLayout {
  shape?: TableShape;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  rotation?: number;
}

export interface FloorTable {
  id: string;
  label: string;
  zone: string | null;
  seats: number;
  qrToken: string;
  sessionId: string | null;
  areaId: string | null;
  layout: TableLayout;
}

/** A room or floor drawn to scale (cm), with its zones and fixed features. */
export interface FloorArea {
  id: string;
  name: string;
  width: number;
  height: number;
  version: number;
  elements: PlanElement[];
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
  /** Prices above are the weekend ones (for today, at this branch). */
  weekend?: boolean;
  durationMinutes: number | null;
}

export interface Floor {
  branchName: string;
  tables: FloorTable[];
  areas: FloorArea[];
  sessions: FloorSession[];
  buffetPackages: BuffetPackage[];
}

// --- Floor plan editing -------------------------------------------------------

export const AreaParams = z.object({ areaId: Id });

const Cm = z.number().finite().min(0).max(20000);
const Size = z.number().finite().min(5).max(20000);
const Rotation = z.number().finite().min(-360).max(720);

export const CreateAreaBody = z.object({
  name: z.string().trim().min(1).max(60),
  width: z.number().int().min(200).max(20000),
  height: z.number().int().min(200).max(20000),
});
export type CreateAreaBody = z.infer<typeof CreateAreaBody>;

const ELEMENT_KINDS = ["zone", "wall", "door", "window", "counter", "kitchen", "bar", "restroom", "stairs", "plant", "label"] as const satisfies readonly ElementKind[];

export const SaveAreaBody = z.object({
  /** The version the editor loaded; a newer one on the server means someone else saved first. */
  version: z.number().int().min(1),
  name: z.string().trim().min(1).max(60),
  width: z.number().int().min(200).max(20000),
  height: z.number().int().min(200).max(20000),
  elements: z.array(z.object({
    id: Id,
    kind: z.enum(ELEMENT_KINDS),
    label: z.string().trim().max(60).nullable(),
    color: z.string().regex(/^#[0-9a-f]{6}$/).nullable(),
    x: Cm, y: Cm, w: Size, h: Size, rotation: Rotation,
  })).max(500),
  tables: z.array(z.object({
    id: Id,
    label: z.string().trim().min(1).max(20),
    seats: z.number().int().min(1).max(50),
    shape: z.enum(["rect", "round", "booth"]),
    x: Cm, y: Cm, w: z.number().min(30).max(1000), h: z.number().min(30).max(1000), rotation: Rotation,
  })).max(300),
});
export type SaveAreaBody = z.infer<typeof SaveAreaBody>;
