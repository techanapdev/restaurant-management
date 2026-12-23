import { job } from "@/lib/api/jobs";
import { syncAllMenus } from "@/lib/line/menus";

/** GET /api/v1/jobs/line-menus — daily: members whose level changed as time went by get its LINE menu. */
export const GET = job(syncAllMenus);
