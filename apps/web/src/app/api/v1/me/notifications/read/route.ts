import { route } from "@/lib/api/route";
import { markAllRead } from "@/modules/notifications/server/notification-service";

/** POST /api/v1/me/notifications/read — mark all as read. */
export const POST = route({}, ({ supabase }) => markAllRead(supabase));
