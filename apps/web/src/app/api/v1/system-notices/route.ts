import { route } from "@/lib/api/route";
import { NoticeBody } from "@/modules/status/schema";
import { saveNotice } from "@/modules/status/server/status-service";

/** POST /api/v1/system-notices — tell every shop about a problem or planned work (platform admin). */
export const POST = route({ body: NoticeBody }, ({ supabase, body }) => saveNotice(supabase, null, body));
