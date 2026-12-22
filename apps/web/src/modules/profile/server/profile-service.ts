import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import type { MyProfile, ProfileBody } from "../schema";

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

export async function getMyProfile(db: Db, user: { id: string; email: string }): Promise<MyProfile> {
  const p = unwrap(await db.from("profiles").select("display_name, avatar_path").eq("user_id", user.id).maybeSingle());
  const urls = await avatarUrls(db, [p?.avatar_path ?? null]);
  return {
    userId: user.id,
    email: user.email,
    displayName: p?.display_name ?? null,
    avatarUrl: p?.avatar_path ? (urls.get(p.avatar_path) ?? null) : null,
  };
}

export async function updateMyProfile(db: Db, user: { id: string; email: string }, body: ProfileBody) {
  rows(await db.from("profiles").update({ display_name: body.displayName }).eq("user_id", user.id).select("user_id"));
  return getMyProfile(db, user);
}

/** Set (or clear) the caller's photo, deleting the replaced file. */
export async function setMyAvatar(db: Db, user: { id: string; email: string }, path: string | null) {
  if (path !== null && !path.startsWith(`${user.id}/`)) {
    throw new ApiError(422, "rule_violation", "รูปไม่ได้อยู่ในโฟลเดอร์ของคุณ");
  }
  const before = unwrap(await db.from("profiles").select("avatar_path").eq("user_id", user.id).maybeSingle());
  rows(await db.from("profiles").update({ avatar_path: path }).eq("user_id", user.id).select("user_id"));
  if (before?.avatar_path && before.avatar_path !== path) {
    // Best effort: a leftover file costs a little storage, never correctness.
    const { error } = await db.storage.from("avatars").remove([before.avatar_path]);
    if (error) console.warn("avatar cleanup failed", { path: before.avatar_path, error: error.message });
  }
  return getMyProfile(db, user);
}
