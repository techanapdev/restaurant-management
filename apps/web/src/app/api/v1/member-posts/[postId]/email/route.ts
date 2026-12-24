import { route } from "@/lib/api/route";
import { SegmentBody } from "@/lib/members/segment-schema";
import { PostParams } from "@/modules/member-area/schema";
import { postEmailStatus, queuePostEmail } from "@/modules/member-area/server/post-email-service";

/** GET /api/v1/member-posts/:postId/email — who can get it by email and how sending is going (promo.manage). */
export const GET = route({ params: PostParams, query: SegmentBody }, ({ supabase, params, query }) => postEmailStatus(supabase, params.postId, query));

/** POST /api/v1/member-posts/:postId/email — queue it for every member of the group who agreed to email, confirmed the address, and has not had it. */
export const POST = route({ params: PostParams, body: SegmentBody }, ({ supabase, params, body }) => queuePostEmail(supabase, params.postId, body));
