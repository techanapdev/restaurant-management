import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import type { Database } from "@rm/db";
import { CHANNEL_HEADERS, SUPABASE_KEY, SUPABASE_URL } from "./env";

/** Request-scoped client acting as the signed-in user (RLS applies). */
export async function createClient() {
  const cookieStore = await cookies();
  // supabase-js reads the clock to check the session's expiry. With cacheComponents that read
  // must come after io(), or Next logs a prerender error on every dashboard request.
  await io();
  return createServerClient<Database>(SUPABASE_URL, SUPABASE_KEY, {
    global: { headers: CHANNEL_HEADERS },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component: proxy.ts refreshes the session instead.
        }
      },
    },
  });
}
