import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { AccessScope } from "@rm/platform/rbac";
import { createClient } from "./supabase/server";

/** Data access layer: the only place pages get the user and their access from. */
export const getUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  return { id: data.claims.sub, email: (data.claims.email as string | undefined) ?? "" };
});

export const getAccess = cache(async (): Promise<{ scopes: AccessScope[]; platformRole: string | null }> => {
  const user = await getUser();
  const supabase = await createClient();
  const [{ data: scopes, error }, { data: staff }] = await Promise.all([
    supabase.rpc("my_access"),
    supabase.from("platform_staff").select("role").eq("user_id", user.id).eq("active", true).maybeSingle(),
  ]);
  if (error) throw error;
  return { scopes: (scopes ?? []) as AccessScope[], platformRole: staff?.role ?? null };
});
