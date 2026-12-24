import { route } from "@/lib/api/route";
import { ReceivedBody, StatementParams } from "@/modules/delivery-apps/schema";
import { deleteStatement, setReceived } from "@/modules/delivery-apps/server/payout-service";

/** PATCH /api/v1/branches/:branchId/delivery-statements/:statementId — what reached the bank (dayclose.perform). */
export const PATCH = route({ params: StatementParams, body: ReceivedBody }, ({ supabase, params, body }) => setReceived(supabase, params.statementId, body));

/** DELETE /api/v1/branches/:branchId/delivery-statements/:statementId — remove a report file with its lines (dayclose.perform). */
export const DELETE = route({ params: StatementParams }, ({ supabase, params }) => deleteStatement(supabase, params.statementId));
