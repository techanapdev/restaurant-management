import { route } from "@/lib/api/route";
import { ChangeParams, DecideBody } from "@/modules/connections/schema";
import { decideChange } from "@/modules/connections/server/connection-service";

/** POST /api/v1/ai-changes/:changeId — approve, turn down or undo what an AI app asked to change (owner). */
export const POST = route({ params: ChangeParams, body: DecideBody }, ({ supabase, params, body }) => decideChange(supabase, params.changeId, body.step));
