import { route } from "@/lib/api/route";
import { AlertParams } from "@/modules/staff-alerts/schema";
import { checkAlert } from "@/modules/staff-alerts/server/alert-service";

/** POST /api/v1/staff-alerts/:alertId/check — someone looked into it; not the person it is about (report.read). */
export const POST = route({ params: AlertParams }, ({ supabase, params }) => checkAlert(supabase, params.alertId));
