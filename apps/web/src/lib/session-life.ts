import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@rm/db";
import type { AccessScope } from "@rm/platform/rbac";
import { sessionKindFor, startSession, type SessionKind } from "@rm/platform/session";
import { cookies } from "next/headers";
import { SESSION_LIFE_COOKIE, sessionLifeCookie } from "./session-life-cookie";

/**
 * Call right after a sign-in: remembers how long it lasts on this device (proxy.ts ends it).
 * Without `kind` the person's roles decide.
 */
export async function beginSession(db: SupabaseClient<Database>, kind?: SessionKind) {
  let life = kind;
  if (!life) {
    const [{ data: scopes }, { data: user }] = await Promise.all([db.rpc("my_access"), db.auth.getUser()]);
    const id = user.user?.id ?? "";
    const [{ data: staff }, { data: partner }] = await Promise.all([
      db.from("platform_staff").select("role").eq("user_id", id).eq("active", true).limit(1),
      db.from("partner_members").select("partner_id").eq("user_id", id).limit(1),
    ]);
    life = sessionKindFor((scopes ?? []) as AccessScope[], { isSetupTeam: !!staff?.length || !!partner?.length });
  }
  const c = sessionLifeCookie(startSession(life, Math.floor(Date.now() / 1000)));
  (await cookies()).set(c.name, c.value, c.options);
}

export const endSession = async () => void (await cookies()).delete(SESSION_LIFE_COOKIE);
