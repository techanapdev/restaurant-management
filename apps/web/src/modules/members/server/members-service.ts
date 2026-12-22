import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rows } from "@/lib/api/route";
import type { Customer } from "../schema";

type Db = SupabaseClient<Database>;

/** The brand's customers, most recently seen first (RLS: member.read). */
export async function listCustomers(db: Db, tenantId: string, limit = 200): Promise<Customer[]> {
  const list = rows(
    await db
      .from("customers")
      .select("id, display_name, picture_url, line_user_id, phone, first_seen_at, last_seen_at")
      .eq("tenant_id", tenantId)
      .order("last_seen_at", { ascending: false })
      .limit(limit),
  );
  return list.map((c) => ({
    id: c.id,
    displayName: c.display_name,
    pictureUrl: c.picture_url,
    viaLine: c.line_user_id !== null,
    phone: c.phone,
    firstSeenAt: c.first_seen_at,
    lastSeenAt: c.last_seen_at,
  }));
}
