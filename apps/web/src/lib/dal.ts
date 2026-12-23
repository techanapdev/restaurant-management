import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { can, tenantsOf, type AccessScope, type Permission } from "@rm/platform/rbac";
import { createClient } from "./supabase/server";

/** Data access layer: the only place pages get the user and their access from. */
export const getUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  return { id: data.claims.sub, email: (data.claims.email as string | undefined) ?? "" };
});

export interface Access {
  scopes: AccessScope[];
  platformRole: string | null;
  /** Partners the user sells and sets up shops for. */
  partners: Array<{ id: string; name: string }>;
  /** Platform staff or a partner member: creates shops and sets them up. */
  isSetupTeam: boolean;
}

export const getAccess = cache(async (): Promise<Access> => {
  const user = await getUser();
  const supabase = await createClient();
  const [{ data: scopes, error }, { data: staff }, { data: memberships }] = await Promise.all([
    supabase.rpc("my_access"),
    supabase.from("platform_staff").select("role").eq("user_id", user.id).eq("active", true).maybeSingle(),
    supabase.from("partner_members").select("partners!inner(id, name, active)").eq("user_id", user.id),
  ]);
  if (error) throw error;
  const partners = (memberships ?? []).map((m) => m.partners).filter((p) => p.active).map(({ id, name }) => ({ id, name }));
  const platformRole = staff?.role ?? null;
  return { scopes: (scopes ?? []) as AccessScope[], platformRole, partners, isSetupTeam: platformRole !== null || partners.length > 0 };
});

/** 404 unless the user is on the setup team (platform staff or partner member). */
export async function requireSetupTeam() {
  const access = await getAccess();
  if (!access.isSetupTeam) notFound();
  return access;
}

/** 404 for anyone but platform admins. */
export async function requirePlatformAdmin() {
  const access = await getAccess();
  if (access.platformRole !== "admin") notFound();
  return access;
}

/** 404 unless the user answers requests: platform admins, and partner members for their own shops. */
export async function requireRequestHandler() {
  const access = await getAccess();
  if (access.platformRole !== "admin" && access.partners.length === 0) notFound();
  return access;
}

/**
 * Page guard for UI routes: 404 unless the user holds `perm` here. (The
 * database enforces the real rule; this avoids rendering screens that would
 * only show errors.)
 */
export async function requirePermission(perm: Permission, where: { tenantId: string; branchId?: string }) {
  const { scopes } = await getAccess();
  if (!can(scopes, perm, where)) notFound();
}

export interface ReachableTenant {
  id: string;
  name: string;
  brandWide: boolean;
  branches: Array<{ id: string; name: string }>;
}

/**
 * Shops and branches the user can open, for navigation. A brand-wide role reaches every
 * branch, so those come from the branches table (RLS limits them to this user's shops).
 */
export const getReachableTenants = cache(async (): Promise<ReachableTenant[]> => {
  const { scopes } = await getAccess();
  const tenants = tenantsOf(scopes);
  const brandIds = tenants.filter((t) => t.brandWide).map((t) => t.id);
  if (brandIds.length === 0) return tenants;
  const supabase = await createClient();
  const { data } = await supabase.from("branches").select("id, name, tenant_id").in("tenant_id", brandIds).eq("active", true).order("created_at");
  return tenants.map((t) =>
    t.brandWide ? { ...t, branches: (data ?? []).filter((b) => b.tenant_id === t.id).map(({ id, name }) => ({ id, name })) } : t,
  );
});

/** The partner who opened this shop bills it, not us: its owner sees no plans, prices or payment pages. */
export const isPartnerBilled = cache(async (tenantId: string): Promise<boolean> => {
  const supabase = await createClient();
  const { data } = await supabase.from("tenants").select("managed_by").eq("id", tenantId).maybeSingle();
  return data?.managed_by === "partner";
});
