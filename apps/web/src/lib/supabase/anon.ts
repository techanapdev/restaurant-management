import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@rm/db";
import { CHANNEL_HEADERS, SUPABASE_KEY, SUPABASE_URL } from "./env";

/** Nobody's client: no cookies, so a visitor's expired session can't make a health check fail. */
export const createAnonClient = () =>
  createSupabaseClient<Database>(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: CHANNEL_HEADERS },
  });
