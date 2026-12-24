import { withOpenApiLimit } from "@/lib/api/open-api";
import { publicRoute } from "@/lib/api/route";
import { openShop } from "@/modules/connections/server/open-api-service";

/** GET /api/v1/open/shop — for other systems (Authorization: Bearer <API key>): the shop and its branches. */
export const GET = withOpenApiLimit(publicRoute({}, ({ headers }) => openShop(headers)));
