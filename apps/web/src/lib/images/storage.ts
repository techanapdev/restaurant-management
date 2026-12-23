import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Delete a replaced picture. The new one is already in use, so a failure is only logged. */
export async function removePublicImage(db: SupabaseClient<Database>, path: string, event: string) {
  const { error } = await db.storage.from("menu-images").remove([path]);
  if (error) console.error(JSON.stringify({ level: "warn", event }));
}
