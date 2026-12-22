import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { can, type AccessScope, type Permission } from "@rm/platform/rbac";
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

/**
 * Page guard for UI routes: 404 unless the user holds `perm` here. (The
 * database enforces the real rule; this avoids rendering screens that would
 * only show errors.)
 */
export async function requirePermission(perm: Permission, where: { tenantId: string; branchId?: string }) {
  const { scopes } = await getAccess();
  if (!can(scopes, perm, where)) notFound();
}
