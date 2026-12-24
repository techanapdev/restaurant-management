// Ordering ahead from the shop's own link: the public page, the customer's status link, and the staff side.
import { z } from "zod";
import { MAX_QR_LINE_QTY, type BillPolicy, type SaleTime } from "@rm/restaurant";
import type { ModifierGroupDto } from "@/lib/menu/modifiers";
import { Id, Phone } from "@/lib/schemas";
import type { PreorderMode, PreorderSettings, PreorderState } from "./constants";

export { BranchParams } from "@/lib/schemas";
export const TokenParams = z.object({ token: Id });
export const PreorderParams = z.object({ preorderId: Id });

const Clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "เวลาไม่ถูกต้อง");
const Baht = (max: number) => z.number().min(0, "ต้องไม่ติดลบ").max(max).multipleOf(0.01);

export const SettingsBody = z.object({
  pickup: z.boolean(),
  delivery: z.boolean(),
  openTime: Clock,
  lastTime: Clock,
  days: z.array(z.number().int().min(1).max(7)).min(1, "เลือกอย่างน้อย 1 วัน").max(7),
  slotMinutes: z.union([z.literal(10), z.literal(15), z.literal(30), z.literal(60)]),
  leadMinutes: z.number().int().min(5).max(1440),
  maxDaysAhead: z.number().int().min(0).max(14),
  maxPerSlot: z.number().int().min(1).max(200).nullable(),
  deliveryFee: Baht(10_000),
  deliveryMin: Baht(100_000),
  deliveryArea: z.string().trim().max(200).nullable(),
  note: z.string().trim().max(300).nullable(),
}).refine((s) => s.lastTime >= s.openTime, { path: ["lastTime"], error: "ต้องไม่ก่อนเวลาแรก" }) satisfies z.ZodType<PreorderSettings>;

/** Body of POST /api/v1/preorder/:branchId. `website` is a honeypot: people never see or fill it. */
export const PlacePreorderBody = z.object({
  /** Made on the phone; resending the same id never orders twice. */
  id: Id,
  mode: z.enum(["pickup", "delivery"]),
  wantedAt: z.iso.datetime({ offset: true }),
  items: z.array(z.object({
    id: Id,
    menuItemId: Id,
    qty: z.number().int().min(1).max(MAX_QR_LINE_QTY),
    note: z.string().trim().max(200).nullish(),
    /** Chosen option ids; the database checks them and sets prices. */
    modifierIds: z.array(Id).max(20).default([]),
  })).min(1).max(30),
  name: z.string().trim().min(1, "กรอกชื่อผู้สั่ง").max(100, "ชื่อยาวเกินไป"),
  phone: Phone,
  address: z.string().trim().max(400, "ไม่เกิน 400 ตัวอักษร").optional(),
  note: z.string().trim().max(300, "ไม่เกิน 300 ตัวอักษร").optional(),
  consent: z.literal(true, { error: "ต้องยอมรับก่อนสั่ง" }),
  website: z.string().max(200).optional(),
}).refine((b) => b.mode !== "delivery" || (b.address ?? "").length >= 10, { path: ["address"], error: "กรอกที่อยู่จัดส่งให้ครบ" });
export type PlacePreorderBody = z.input<typeof PlacePreorderBody>;

export const DecideBody = z.object({
  /** accept: to the kitchen at once when wanted soon, otherwise kept for its time. kitchen: now. */
  action: z.enum(["accept", "kitchen", "refuse"]),
  /** Shown to the customer when refused. */
  reason: z.string().trim().max(120).nullish(),
});
export type DecideBody = z.infer<typeof DecideBody>;

/** Prices in baht: dine-in, and what differs for taking away or delivery. */
export interface PreorderMenuItem {
  menuItemId: string;
  categoryId: string | null;
  name: string;
  description: string | null;
  price: number;
  takeawayPrice: number | null;
  deliveryPrice: number | null;
  imageUrl: string | null;
  soldOut: boolean;
  /** When it can be had; null: always. */
  saleTimes: SaleTime[] | null;
  modifierGroupIds: string[];
}

export interface PreorderMenu {
  shop: { name: string; theme: unknown; logoUrl: string | null; coverUrl: string | null };
  branch: { name: string; theme: unknown };
  pickup: boolean;
  delivery: boolean;
  deliveryFee: number;
  deliveryMin: number;
  deliveryArea: string | null;
  note: string | null;
  leadMinutes: number;
  timezone: string;
  policy: BillPolicy;
  /** Times that can be chosen now, soonest first. */
  slots: string[];
  categories: Array<{ id: string; name: string }>;
  items: PreorderMenuItem[];
  modifierGroups: ModifierGroupDto[];
}

export interface PreorderLine { id: string; name: string; qty: number; unitPrice: number; note: string | null }

/** What the customer's private link shows. */
export interface PreorderDetails {
  shopName: string;
  branchName: string;
  branchId: string;
  /** Four characters both sides call the order by. */
  code: string;
  mode: PreorderMode;
  state: PreorderState;
  wantedAt: string;
  reason: string | null;
  /** Pickup number, when the branch gives them. */
  queue: string | null;
  items: PreorderLine[];
  deliveryFee: number;
  total: number;
  name: string | null;
  address: string | null;
  note: string | null;
  canCancel: boolean;
}

/** An order ahead as staff see it until it is handed over. */
export interface StaffPreorder {
  id: string;
  code: string;
  mode: PreorderMode;
  state: "waiting" | "accepted" | "kitchen" | "ready";
  wantedAt: string;
  createdAt: string;
  /** When the kitchen should start. */
  kitchenAt: string;
  items: PreorderLine[];
  deliveryFee: number;
  total: number;
  name: string | null;
  phone: string | null;
  address: string | null;
  note: string | null;
}
