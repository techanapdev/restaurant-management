import "server-only";
import { ApiError } from "@/lib/api/errors";
import { tooManyMessage } from "@rm/platform/rate-limit";
import { rateLimitWait } from "@/lib/api/rate-limit";
import { unwrap } from "@/lib/api/route";
import { menuImageUrl } from "@/lib/images/urls";
import { createAdminClient } from "@/lib/supabase/admin";
import { BOOKING_NOTICE_VERSION } from "../constants";
import { OnlineBookingBody, type Availability, type BookingDetails, type BookingPlace } from "../schema";

/*
 * The public booking page. Customers have no account, so these run as service_role:
 * the database functions apply every rule (hours, party size, consent, one booking per
 * phone per day, no double booking); the routes rate-limit per IP first.
 */

export async function availability(branchId: string, date: string, party: number): Promise<Availability> {
  const admin = createAdminClient();
  return unwrap(await admin.rpc("booking_availability", { p_branch: branchId, p_date: date, p_party: party })) as unknown as Availability;
}

/** The branch and its shop's look, or null when the link is wrong or the shop is closed. */
export async function bookingPlace(branchId: string): Promise<BookingPlace | null> {
  try {
    const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
    const { branchName } = await availability(branchId, today, 2);
    // Only for a branch the check above let through: what its other customer pages show anyone.
    const { shop } = unwrap(await createAdminClient().from("branches")
      .select("shop:tenants!inner(name, logo_path, cover_path)").eq("id", branchId).single())!;
    return {
      branchName, shopName: shop.name,
      logoUrl: shop.logo_path && menuImageUrl(shop.logo_path), coverUrl: shop.cover_path && menuImageUrl(shop.cover_path),
    };
  } catch {
    return null;
  }
}

export async function bookOnline(branchId: string, input: OnlineBookingBody) {
  const body = OnlineBookingBody.parse(input);
  // A filled honeypot gets a believable answer and books nothing.
  if (body.website) return { token: null, startsAt: body.startsAt, party: body.party };
  const wait = await rateLimitWait([{ bucket: "booking_phone", key: body.phone.replace(/^\+66/, "0") }]);
  if (wait > 0) throw new ApiError(429, "rate_limited", tooManyMessage(wait));
  const admin = createAdminClient();
  const result = unwrap(
    await admin.rpc("book_table_online", {
      p_branch: branchId,
      p_starts_at: body.startsAt,
      p_party: body.party,
      p_name: body.name,
      p_phone: body.phone,
      p_privacy_notice_version: BOOKING_NOTICE_VERSION,
      p_area: body.areaId ?? undefined,
      p_note: body.note || undefined,
    }),
  ) as { token: string; startsAt: string; party: number };
  return { token: result.token, startsAt: result.startsAt, party: result.party };
}

export async function bookingByToken(token: string): Promise<BookingDetails> {
  const admin = createAdminClient();
  const found = unwrap(await admin.rpc("reservation_by_token", { p_token: token })) as unknown as BookingDetails | null;
  if (!found) throw ApiError.notFound("ไม่พบการจองนี้");
  return found;
}

export async function cancelByToken(token: string): Promise<BookingDetails> {
  const admin = createAdminClient();
  return unwrap(await admin.rpc("cancel_reservation_by_token", { p_token: token })) as unknown as BookingDetails;
}
