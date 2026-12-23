import { route } from "@/lib/api/route";
import { BranchParams, ListQuery, StaffBookingBody } from "@/modules/reservations/schema";
import { createReservation, listReservations } from "@/modules/reservations/server/reservations-service";

/** GET /api/v1/branches/:branchId/reservations?date — one day's bookings (table.read). */
export const GET = route({ params: BranchParams, query: ListQuery }, ({ supabase, params, query }) =>
  listReservations(supabase, params.branchId, query.date),
);

/** POST /api/v1/branches/:branchId/reservations — staff book for a caller (order.write; checked in the database). */
export const POST = route({ params: BranchParams, body: StaffBookingBody }, ({ supabase, params, body }) =>
  createReservation(supabase, params.branchId, body),
);
