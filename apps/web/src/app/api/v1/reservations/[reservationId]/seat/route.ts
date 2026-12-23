import { route } from "@/lib/api/route";
import { ReservationParams } from "@/modules/reservations/schema";
import { seat } from "@/modules/reservations/server/reservations-service";

/** POST /api/v1/reservations/:reservationId/seat — the party arrived: open their tables. */
export const POST = route({ params: ReservationParams }, ({ supabase, params }) => seat(supabase, params.reservationId));
