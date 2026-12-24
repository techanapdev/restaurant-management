import { after } from "next/server";
import { route } from "@/lib/api/route";
import { sendWebhooks } from "@/lib/webhooks/send";
import { BranchParams, CloseDayBody } from "@/modules/day-close/schema";
import { closeDay, getDayCloseStatus } from "@/modules/day-close/server/day-close-service";
import { sendCloseReports } from "@/modules/line-reports/server/report-service";

/** GET /api/v1/branches/:branchId/day-close — open drawer and today's running totals (dayclose.perform or report.read). */
export const GET = route({ params: BranchParams }, ({ supabase, params }) => getDayCloseStatus(supabase, params.branchId));

/** POST /api/v1/branches/:branchId/day-close — close today: counts and closes the open drawer (dayclose.perform). */
export const POST = route({ params: BranchParams, body: CloseDayBody }, async ({ supabase, params, body }) => {
  const closed = await closeDay(supabase, params.branchId, body);
  const { id } = closed;
  if (id) after(() => sendCloseReports(id)); // LINE never holds up a close
  after(sendWebhooks);
  return closed;
});
