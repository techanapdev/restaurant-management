import { getPickupTicket } from "../api-client";

const PATIENCE_MS = 5_000;

/** Upload a new order and read the number it was given; null if that takes too long (the list shows it later). */
export async function pickupNumber(orderId: string, upload: () => Promise<string>): Promise<string | null> {
  const ask = async () => ((await upload()) === "synced" ? ((await getPickupTicket(orderId))?.number ?? null) : null);
  const giveUp = new Promise<null>((resolve) => setTimeout(() => resolve(null), PATIENCE_MS));
  return Promise.race([ask().catch(() => null), giveUp]);
}
