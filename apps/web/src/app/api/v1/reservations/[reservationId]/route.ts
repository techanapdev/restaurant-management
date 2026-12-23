import { route } from "@/lib/api/route";
import { ReservationParams, StatusBody } from "@/modules/reservations/schema";
import { setStatus } from "@/modules/reservations/server/reservations-service";

/** PATCH /api/v1/reservations/:reservationId — cancel, or mark a no-show after the grace period. */
export const PATCH = route({ params: ReservationParams, body: StatusBody }, ({ supabase, params, body }) =>
  setStatus(supabase, params.reservationId, body),
);
