import { route } from "@/lib/api/route";
import { PostParams } from "@/modules/member-area/schema";
import { postStatus, queuePost } from "@/modules/member-area/server/member-area-service";

/** GET /api/v1/member-posts/:postId/line — who can get it by LINE and how sending is going (promo.manage). */
export const GET = route({ params: PostParams }, ({ supabase, params }) => postStatus(supabase, params.postId));

/** POST /api/v1/member-posts/:postId/line — queue it for every member who agreed to news and has not had it. */
export const POST = route({ params: PostParams }, ({ supabase, params }) => queuePost(supabase, params.postId));
