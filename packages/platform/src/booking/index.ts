// Reservations and walk-in queue, shared by restaurant (tables) and salon (chairs/staff).
// Interface only: tables and RPCs come in a later migration.

export type BookingStatus = 'requested' | 'confirmed' | 'seated' | 'no_show' | 'cancelled';

export interface Booking {
  id: string;
  tenantId: string;
  branchId: string;
  /** Restaurant: table/zone; salon: chair or staff member. */
  resourceId: string | null;
  partySize: number;
  startsAt: string;
  durationMinutes: number;
  customerRef: string | null;
  status: BookingStatus;
}

export interface QueueTicket {
  id: string;
  branchId: string;
  number: number;
  partySize: number;
  issuedAt: string;
  calledAt: string | null;
}
