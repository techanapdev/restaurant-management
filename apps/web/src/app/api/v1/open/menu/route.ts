import { withOpenApiLimit } from "@/lib/api/open-api";
import { publicRoute } from "@/lib/api/route";
import { openMenu } from "@/modules/connections/server/open-api-service";

/** GET /api/v1/open/menu — for other systems (Authorization: Bearer <API key>): dishes and prices, and where branches differ. */
export const GET = withOpenApiLimit(publicRoute({}, ({ headers }) => openMenu(headers)));
