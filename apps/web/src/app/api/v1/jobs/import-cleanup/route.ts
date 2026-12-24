import { job } from "@/lib/api/jobs";
import { cleanUpImports } from "@/modules/imports/server/import-service";

/** GET /api/v1/jobs/import-cleanup — once a day: end imports left for 7 days and delete uploaded files no longer needed. */
export const GET = job(cleanUpImports);
