import { z } from "zod";
import { MAX_QR_LINE_QTY } from "@rm/restaurant";
import { Id } from "@/lib/schemas";
import type { ModifierGroupDto } from "@/lib/menu/modifiers";

export const QrParams = z.object({ token: Id });

export const PlaceQrOrderBody = z.object({
  /** Generated on the phone; resending the same id never orders twice. */
  orderId: Id,
  items: z
    .array(
      z.object({
        id: Id,
        menuItemId: Id,
        qty: z.number().int().min(1).max(MAX_QR_LINE_QTY),
        note: z.string().trim().max(200).nullish(),
        /** Chosen option ids; the database checks them and sets prices. */
        modifierIds: z.array(Id).max(20).default([]),
      }),
    )
    .min(1)
    .max(30),
  note: z.string().trim().max(300).nullish(),
});
export type PlaceQrOrderBody = z.infer<typeof PlaceQrOrderBody>;

/** A promotion code to enter, or null to take it off. */
export const QrPromoBody = z.object({ code: z.string().trim().min(1).max(40).nullable() });

export type QrCodeInfo =
  | { ok: true; code: string; promotion: string; kind: "percent" | "amount"; value: number; maxDiscount: number | null; minSubtotal: number; needsMember: boolean; referral: boolean }
  | { ok: false; code: string; message: string };

export interface QrPromo {
  /** The table is open and the shop has something to enter a code for. */
  available: boolean;
  entered: QrCodeInfo | null;
  /** Staff already put a promotion on one of the table's bills. */
  applied: boolean;
}
/** Entering a code: what it gives, or why not; `{ ok: true }` alone after removing it. */
export type QrPromoResult = QrCodeInfo | { ok: true };

export interface QrMenuItem {
  menuItemId: string;
  categoryId: string | null;
  name: string;
  description: string | null;
  /** Baht. */
  price: number;
  imageUrl: string | null;
  stationKey: string | null;
  modifierGroupIds: string[];
}

/** off: the shop turned QR ordering off. visit_only: a sticker where guests get a code when seated. ended: that visit is over. */
export type QrNotice = "off" | "visit_only" | "ended" | "not_open" | "billing";

export interface QrMenu {
  /** The shop's own screens have stopped reaching the server: staff may not see an order. */
  shopUnreachable?: boolean;
  shop: { name: string; theme: unknown; logoPath: string | null; coverPath: string | null };
  branch: { name: string; theme: unknown };
  table: string;
  /** Staff have opened the table and the shop accepts QR orders. */
  orderingOpen: boolean;
  /** Why ordering is closed; null while it is open. */
  notice: QrNotice | null;
  /** The next order waits until staff take it. */
  firstOrderWaits: boolean;
  session: {
    label: string;
    dueAt: string | null;
    buffet: {
      name: string;
      includedItemIds: string[];
      /** Dish limit for customers this round (null: unlimited). */
      round: { max: number; used: number; remaining: number; endsAt: string; endsAtLocal: string } | null;
    } | null;
  } | null;
  categories: Array<{ id: string; name: string }>;
  items: QrMenuItem[];
  /** Listed as sold out; the server refuses them. */
  soldOutItems: QrMenuItem[];
  /** Prices in baht. */
  modifierGroups: ModifierGroupDto[];
}

/** The answer to an order; `inserted` is false when it had been received before. */
export interface PlacedQrOrder {
  orderId: string;
  inserted: boolean;
  status: "accepted" | "waiting" | "refused" | "expired";
}

export interface QrOrderLine {
  id: string;
  name: string;
  qty: number;
  unitPrice: number;
  buffetIncluded: boolean;
  /** waiting: staff have not taken the order yet. refused: they will not. */
  status: "waiting" | "refused" | "pending" | "sent" | "preparing" | "ready" | "served";
  /** Why staff refused it. */
  reason?: string | null;
  orderedAt: string;
}
