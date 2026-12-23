import { route } from "@/lib/api/route";
import { PostBody, PostParams } from "@/modules/member-area/schema";
import { deletePost, updatePost } from "@/modules/member-area/server/member-area-service";

/** PUT /api/v1/member-posts/:postId — edit a post (promo.manage). */
export const PUT = route({ params: PostParams, body: PostBody }, ({ supabase, params, body }) => updatePost(supabase, params.postId, body));

/** DELETE /api/v1/member-posts/:postId — take it down for good; messages already sent stay with members. */
export const DELETE = route({ params: PostParams }, ({ supabase, params }) => deletePost(supabase, params.postId));
