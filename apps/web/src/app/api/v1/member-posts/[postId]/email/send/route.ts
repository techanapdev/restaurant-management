import { route } from "@/lib/api/route";
import { PostParams, SendBody } from "@/modules/member-area/schema";
import { sendPostEmail } from "@/modules/member-area/server/post-email-service";

/** POST /api/v1/member-posts/:postId/email/send — send the next queued emails (promo.manage). */
export const POST = route({ params: PostParams, body: SendBody }, ({ supabase, params, body }) => sendPostEmail(supabase, params.postId, body.retryFailed));
