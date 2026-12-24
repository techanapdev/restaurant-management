import { DELIVERY_APPS, type DeliveryApp, type DeliveryRates } from "@rm/restaurant";
import { z } from "zod";

export const DeliveryAppsBody = z.object({
  /** Commission in percent; an app left out is not offered at the POS. */
  rates: z.partialRecord(z.enum(DELIVERY_APPS.map((a) => a.key)), z.number().min(0, "GP ต้องไม่ติดลบ").max(100, "GP ต้องไม่เกิน 100")),
});
export type DeliveryAppsBody = z.infer<typeof DeliveryAppsBody>;
export const DeliveryReportQuery = z.object({ from: z.iso.date(), to: z.iso.date() });
export type DeliveryReportQuery = z.infer<typeof DeliveryReportQuery>;

export interface DeliveryAppSales {
  app: DeliveryApp;
  orders: number;
  /** Baht. The fee is worked out at today's rate. */
  sales: number;
  rate: number;
  fee: number;
  net: number;
}
export type { DeliveryRates };
