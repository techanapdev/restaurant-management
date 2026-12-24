import { DELIVERY_APPS, DELIVERY_REF_MAX } from "@rm/restaurant";
import { z } from "zod";
import { Id } from "@/lib/schemas";

const SyncItem = z.object({
  id: Id,
  menu_item_id: Id,
  name: z.string().trim().min(1).max(120),
  qty: z.number().int().min(1).max(99),
  unit_price: z.number().min(0).max(1_000_000),
  station_key: z.string().max(40).nullish(),
  note: z.string().max(200).nullish(),
  modifiers: z.array(z.unknown()).max(20).optional(),
});

const SyncOrder = z.object({
  order: z.object({
    id: Id,
    tenant_id: Id,
    branch_id: Id,
    session_id: Id.nullish(),
    channel: z.enum(["dine_in", "takeaway", "qr", "line", "delivery"]),
    delivery_app: z.enum(DELIVERY_APPS.map((a) => a.key)).nullish(),
    delivery_ref: z.string().trim().max(DELIVERY_REF_MAX).nullish(),
    pay_timing: z.enum(["before", "after"]).optional(),
    device_id: z.string().max(64).optional(),
    note: z.string().max(500).nullish(),
    client_created_at: z.iso.datetime({ offset: true }),
    ticket_printed_at: z.iso.datetime({ offset: true }).nullish(),
  }),
  items: z.array(SyncItem).min(1).max(100),
});

export const SyncOrdersBody = z.object({ orders: z.array(SyncOrder).min(1).max(50) });
export type SyncOrdersBody = z.infer<typeof SyncOrdersBody>;

export interface SyncOrdersResult {
  results: Array<{ order_id: string; inserted: boolean }>;
}
