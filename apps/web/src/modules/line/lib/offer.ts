import { date, thb } from "@/lib/format";
import { describeDiscount } from "@/lib/promotions/describe";
import type { Offer } from "../schema";

export const offerText = (o: Offer) => describeDiscount(o);

/** Small print for a card: minimum bill and last day. */
export const offerNotes = (o: Offer, endsAt?: string | null) => [
  ...(o.minSubtotal > 0 ? [`เมื่อยอดบิลถึง ${thb(o.minSubtotal)}`] : []),
  ...(endsAt ? [`ใช้ได้ถึง ${date(endsAt)}`] : []),
];
