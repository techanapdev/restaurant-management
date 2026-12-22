import { route } from "@/lib/api/route";
import { ProfileBody } from "@/modules/profile/schema";
import { getMyProfile, updateMyProfile } from "@/modules/profile/server/profile-service";

/** GET /api/v1/me — the signed-in user's profile (with a signed photo link). */
export const GET = route({}, ({ supabase, user }) => getMyProfile(supabase, user));

/** PATCH /api/v1/me — change the display name. */
export const PATCH = route({ body: ProfileBody }, ({ supabase, user, body }) => updateMyProfile(supabase, user, body));
