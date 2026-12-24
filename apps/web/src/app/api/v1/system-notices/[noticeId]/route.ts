import { route } from "@/lib/api/route";
import { NoticeBody, NoticeParams } from "@/modules/status/schema";
import { saveNotice } from "@/modules/status/server/status-service";

/** PUT /api/v1/system-notices/:noticeId — change a notice, or close it with `resolved` (platform admin). */
export const PUT = route({ params: NoticeParams, body: NoticeBody }, ({ supabase, params, body }) => saveNotice(supabase, params.noticeId, body));
