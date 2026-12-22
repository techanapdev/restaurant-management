import { z } from "zod";
import { MAX_QR_LINE_QTY } from "@rm/restaurant";
import { Id } from "@/lib/schemas";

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
      }),
    )
    .min(1)
    .max(30),
  note: z.string().trim().max(300).nullish(),
});
export type PlaceQrOrderBody = z.infer<typeof PlaceQrOrderBody>;

export interface QrMenuItem {
  menuItemId: string;
  categoryId: string | null;
  name: string;
  description: string | null;
  /** Baht. */
  price: number;
  imageUrl: string | null;
  stationKey: string | null;
}

export interface QrMenu {
  shop: { name: string; theme: unknown };
  branch: { name: string; theme: unknown };
  table: string;
  /** Staff have opened the table and the shop accepts QR orders. */
  orderingOpen: boolean;
  session: {
    label: string;
    dueAt: string | null;
    buffet: { name: string; includedItemIds: string[] } | null;
  } | null;
  categories: Array<{ id: string; name: string }>;
  items: QrMenuItem[];
}

export interface QrOrderLine {
  id: string;
  name: string;
  qty: number;
  unitPrice: number;
  buffetIncluded: boolean;
  status: "pending" | "sent" | "preparing" | "ready" | "served";
  orderedAt: string;
}
