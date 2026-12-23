import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rows, unwrap } from "@/lib/api/route";
import type { ContactRequestBody } from "@/modules/requests/schema";
import type { ContactChannels, ContactChannelsValues, ShopContact } from "../schema";

type Db = SupabaseClient<Database>;

export async function shopContact(db: Db, tenantId: string): Promise<ShopContact> {
  return unwrap(await db.rpc("shop_contact", { p_tenant: tenantId })) as unknown as ShopContact;
}

/** "Please contact me": lands in the partner's inbox, or ours. One open request per shop. */
export async function requestContact(db: Db, tenantId: string, body: ContactRequestBody) {
  return { id: unwrap(await db.rpc("request_shop_contact", { p_tenant: tenantId, p_topic: body.topic, p_message: body.message })) };
}

/** The channels this user may see (their partners' own; platform staff see all). */
export async function contactChannels(db: Db): Promise<ContactChannels[]> {
  return rows(await db.from("contact_channels").select("partner_id, phone, line_url, email")).map((c) => ({
    partnerId: c.partner_id, phone: c.phone, lineUrl: c.line_url, email: c.email,
  }));
}

export async function saveChannels(db: Db, v: ContactChannelsValues) {
  const { error } = await db.rpc("save_contact_channels", {
    p_partner: v.partnerId as string, p_phone: v.phone, p_line_url: v.line, p_email: v.email, // null = our team
  });
  if (error) unwrap({ data: null, error });
  return { saved: true };
}
