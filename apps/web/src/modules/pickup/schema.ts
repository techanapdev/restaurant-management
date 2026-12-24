// Counter pickup: queue numbers, calling them, and the customer screen.
import { z } from "zod";
import { Id } from "@/lib/schemas";

export { BranchParams } from "@/lib/schemas";
export const OrderParams = z.object({ orderId: Id });
export const DisplayParams = z.object({ token: Id });

export const PickupActionBody = z.object({ action: z.enum(["call", "collect"]) });
export type PickupAction = z.infer<typeof PickupActionBody>["action"];
export const PickupSettingsBody = z.object({ enabled: z.boolean() });
export type PickupSettingsBody = z.infer<typeof PickupSettingsBody>;

export interface PickupSettings {
  enabled: boolean;
  /** The customer screen's link; null until it was first turned on. */
  token: string | null;
}

export type PickupState = "preparing" | "called" | "collected";

export interface PickupTicket {
  orderId: string;
  number: string;
  state: PickupState;
  createdAt: string;
  calledAt: string | null;
}

/** What the customer screen gets: numbers, nothing about who or what. */
export interface PickupDisplay {
  shop: string;
  branch: string;
  enabled: boolean;
  /** Newest call first. `call` changes each time the number is called. */
  called: Array<{ number: string; call: string }>;
  preparing: string[];
}
