import { route } from "@/lib/api/route";
import { AvatarBody } from "@/modules/profile/schema";
import { setMyAvatar } from "@/modules/profile/server/profile-service";

/** PUT /api/v1/me/avatar — attach an uploaded photo (the old one is deleted). */
export const PUT = route({ body: AvatarBody }, ({ supabase, user, body }) => setMyAvatar(supabase, user, body.path));

/** DELETE /api/v1/me/avatar — remove the photo. */
export const DELETE = route({}, ({ supabase, user }) => setMyAvatar(supabase, user, null));
