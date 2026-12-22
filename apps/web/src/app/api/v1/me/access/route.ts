import { route, unwrap } from "@/lib/api/route";

/** GET /api/v1/me/access — the caller's tenants, branches, roles and permissions. */
export const GET = route({}, async ({ supabase, user }) => ({
  userId: user.id,
  scopes: unwrap(await supabase.rpc("my_access")),
}));
