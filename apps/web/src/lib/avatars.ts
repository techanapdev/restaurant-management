import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";

type Db = SupabaseClient<Database>;

/** Signed links last an hour; pages re-render long before that matters. */
const SIGNED_SECONDS = 60 * 60;

/** Signed links for staff photos the caller may see (RLS on storage decides). */
export async function avatarUrls(db: Db, paths: Array<string | null>): Promise<Map<string, string>> {
  const wanted = [...new Set(paths.filter((p): p is string => !!p))];
  if (wanted.length === 0) return new Map();
  const { data } = await db.storage.from("avatars").createSignedUrls(wanted, SIGNED_SECONDS);
  return new Map((data ?? []).flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl] as const] : [])));
}
