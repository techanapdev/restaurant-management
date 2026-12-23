import { route } from "@/lib/api/route";
import { PostParams, SendBody } from "@/modules/member-area/schema";
import { sendPost } from "@/modules/member-area/server/member-area-service";

/** POST /api/v1/member-posts/:postId/line/send — send the next queued messages (promo.manage). */
export const POST = route({ params: PostParams, body: SendBody }, ({ supabase, params, body }) => sendPost(supabase, params.postId, body.retryFailed));
