import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { FeedbackSettingsBody } from "@/modules/feedback/schema";
import { setFeedback } from "@/modules/feedback/server/feedback-service";

/** PUT /api/v1/branches/:branchId/feedback — ask customers for ratings, or stop (branch.settings). */
export const PUT = route({ params: BranchParams, body: FeedbackSettingsBody }, ({ supabase, params, body }) =>
  setFeedback(supabase, params.branchId, body.enabled),
);
