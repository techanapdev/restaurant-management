import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rows } from "@/lib/api/route";
import type { AppNotification } from "../schema";

type Db = SupabaseClient<Database>;

/** My latest notifications (RLS: only my own rows). */
export async function listMyNotifications(db: Db, limit = 50): Promise<AppNotification[]> {
  return rows(
    await db.from("notifications").select("id, kind, title, body, link, created_at, read_at")
      .order("created_at", { ascending: false }).limit(limit),
  ).map((n) => ({
    id: n.id, kind: n.kind, title: n.title, body: n.body, link: n.link, createdAt: n.created_at, readAt: n.read_at,
  }));
}

export async function countUnread(db: Db): Promise<number> {
  const { count } = await db.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  return count ?? 0;
}

export async function markAllRead(db: Db) {
  rows(await db.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null).select("id"));
  return { ok: true };
}
