import { publicRoute } from "@/lib/api/route";
import { systemStatus } from "@/modules/status/server/status-service";

/** GET /api/v1/status — public: whether each part of the system answers, and the platform's notices. Checked at most every 15 s. */
export const GET = publicRoute({}, () => systemStatus());
