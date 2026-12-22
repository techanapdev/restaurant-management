import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@rm/db";
import { SUPABASE_URL } from "./env";

/**
 * Service-role client: bypasses RLS. Only for work no signed-in user can do,
 * after the caller has been verified some other way (e.g. a LINE ID token).
 * Never import from client code; the key must stay on the server.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set");
  return createSupabaseClient<Database>(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { "x-client-channel": "server" } },
  });
}
