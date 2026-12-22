import type { SyncOrder } from "@rm/restaurant";
import { api } from "@/lib/api/client";
import type { SyncOrdersResult } from "./schema";

export const syncOrders = (orders: SyncOrder[]) =>
  api<SyncOrdersResult>("/orders/sync", { method: "POST", body: { orders } });
