import { route } from "@/lib/api/route";
import { listMyNotifications } from "@/modules/notifications/server/notification-service";

/** GET /api/v1/me/notifications — my latest notifications. */
export const GET = route({}, ({ supabase }) => listMyNotifications(supabase));
