import { route } from "@/lib/api/route";
import { SegmentBody } from "@/lib/members/segment-schema";
import { PostParams } from "@/modules/member-area/schema";
import { postStatus, queuePost } from "@/modules/member-area/server/member-area-service";

/** GET /api/v1/member-posts/:postId/line — who can get it by LINE and how sending is going (promo.manage). */
export const GET = route({ params: PostParams, query: SegmentBody }, ({ supabase, params, query }) => postStatus(supabase, params.postId, query));

/** POST /api/v1/member-posts/:postId/line — queue it for every member of the group who agreed to news and has not had it. */
export const POST = route({ params: PostParams, body: SegmentBody }, ({ supabase, params, body }) => queuePost(supabase, params.postId, body));
