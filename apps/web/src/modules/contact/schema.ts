import { z } from "zod";
import { lineLink, phoneNumber } from "@rm/platform/contact";
import { Id } from "@/lib/schemas";
import type { RequestStatus, RequestTopic } from "@/modules/requests/constants";

/** Who a shop talks to about its plan: its partner, or our team when `partnerName` is null. */
export interface ShopContact {
  partnerName: string | null;
  phone: string | null;
  lineUrl: string | null;
  email: string | null;
  /** The shop's latest request to be contacted, for 30 days after it last moved. */
  request: { status: RequestStatus; topic: RequestTopic; createdAt: string } | null;
}

/** `partnerId` null = our own team. */
export interface ContactChannels {
  partnerId: string | null;
  phone: string | null;
  lineUrl: string | null;
  email: string | null;
}

/** An empty field stays empty; anything else must parse into the stored form. */
const optional = (parse: (s: string) => string | null, message: string) =>
  z.string().trim().max(250).transform((s, ctx) => {
    if (!s) return "";
    const v = parse(s);
    if (v === null) ctx.addIssue({ code: "custom", message });
    return v ?? "";
  });

export const ContactChannelsBody = z.object({
  partnerId: Id.nullable(),
  phone: optional(phoneNumber, "เบอร์โทรไม่ถูกต้อง"),
  line: optional(lineLink, "ใส่ LINE ID เช่น @shop หรือลิงก์จาก LINE"),
  email: z.union([z.literal(""), z.email("อีเมลไม่ถูกต้อง").max(200)]),
});
export type ContactChannelsBody = z.input<typeof ContactChannelsBody>;
export type ContactChannelsValues = z.output<typeof ContactChannelsBody>;
