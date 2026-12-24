import { withOpenApiLimit } from "@/lib/api/open-api";
import { publicRoute } from "@/lib/api/route";
import { BillsQuery } from "@/modules/connections/schema";
import { openBills } from "@/modules/connections/server/open-api-service";

/** GET /api/v1/open/bills?since=…&until=…&branch_id=…&cursor=… — for other systems (Authorization: Bearer <API key>): closed bills, oldest first. */
export const GET = withOpenApiLimit(publicRoute({ query: BillsQuery }, ({ headers, query }) => openBills(headers, query)));
