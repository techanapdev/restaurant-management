import { job } from "@/lib/api/jobs";
import { runLineReports } from "@/modules/line-reports/server/report-service";

/** GET /api/v1/jobs/line-reports — every few minutes: queue round-ups whose time came, send what is waiting. */
export const GET = job(runLineReports);
