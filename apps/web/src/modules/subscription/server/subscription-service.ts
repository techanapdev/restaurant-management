import "server-only";
import type { Database } from "@rm/db";
import { chargeVerdict, failureMessage, omiseUrl, type OmiseCharge } from "@rm/platform/billing";
import { baht, toBaht } from "@rm/restaurant";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import { chargesSince, createCharge, createCustomer, getCharge, OmiseRefused, omiseLocalBase, omiseReady } from "@/lib/omise/api";
import { SITE } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PayBody, Subscription, SubscriptionPayment } from "../schema";

type Db = SupabaseClient<Database>;
type Admin = ReturnType<typeof createAdminClient>;
interface Started { id: string; tenantId: string; amount: number; planName: string; cycle: "monthly" | "yearly" }

/*
 * The database sets the price and decides who may pay. Omise holds the money and the cards.
 * A payment changes only through `settle`, from a charge read straight from Omise: never from
 * what a browser or a webhook body says. The service role records the outcome, because no
 * signed-in user may.
 */

export async function getSubscription(db: Db, tenantId: string): Promise<Subscription> {
  const [tenant, card, payments] = await Promise.all([
    db.from("tenants").select("status, plan_key, paid_until").eq("id", tenantId).maybeSingle(),
    db.from("subscription_cards").select("brand, last_digits, auto_renew").eq("tenant_id", tenantId).maybeSingle(),
    db.from("subscription_payments").select("id, amount, method, automatic, status, created_at, period_end, plans(name)")
      .eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(12),
  ]);
  const t = unwrap(tenant);
  if (!t) throw ApiError.notFound("ไม่พบร้าน");
  const c = unwrap(card);
  return {
    payable: omiseReady(), status: t.status, planKey: t.plan_key, paidUntil: t.paid_until,
    card: c && { brand: c.brand, lastDigits: c.last_digits, autoRenew: c.auto_renew },
    payments: rows(payments).map((p) => ({
      id: p.id, planName: p.plans?.name ?? "", amount: Number(p.amount), method: p.method as "promptpay" | "card",
      automatic: p.automatic, status: p.status as SubscriptionPayment["status"], createdAt: p.created_at, periodEnd: p.period_end,
    })),
  };
}

/** Record what Omise says about a charge. Repeating it changes nothing. */
async function settle(admin: Admin, payment: { id: string; amount: number }, charge: OmiseCharge): Promise<SubscriptionPayment> {
  const verdict = chargeVerdict(charge, { id: payment.id, amount: baht(payment.amount) });
  if (verdict.kind === "mismatch") {
    console.error(JSON.stringify({ level: "error", event: "omise_charge_mismatch", paymentId: payment.id }));
    throw new ApiError(502, "unavailable", "ตรวจสอบการชำระไม่ได้ ติดต่อทีมงาน");
  }
  if (verdict.kind === "pending") {
    const local = omiseLocalBase();
    return {
      id: payment.id, status: "pending", message: null, authorizeUrl: omiseUrl(charge.authorize_uri, local),
      qrUrl: omiseUrl(charge.source?.scannable_code?.image?.download_uri, local),
    };
  }
  const code = verdict.kind === "failed" ? verdict.code : null;
  const status = unwrap(await admin.rpc("settle_subscription_payment", {
    p_payment: payment.id, p_charge: charge.id, p_status: verdict.kind, p_amount: toBaht(charge.amount as never), p_failure: code ?? undefined,
  })) as SubscriptionPayment["status"];
  return view(payment.id, status, code);
}

const view = (id: string, status: SubscriptionPayment["status"], code: string | null): SubscriptionPayment => ({
  id, status, authorizeUrl: null, qrUrl: null,
  message: status === "failed" ? failureMessage(code) : status === "expired" ? "QR หมดอายุแล้ว สร้างใหม่ได้" : null,
});

/** Make the charge for a started payment, remember it, then record its outcome. */
async function charge(admin: Admin, p: Started, how: Record<string, unknown>): Promise<SubscriptionPayment> {
  let made: OmiseCharge;
  try {
    made = await createCharge({
      amount: baht(p.amount), currency: "THB", description: `${SITE.name} ${p.planName} 1 ${p.cycle === "yearly" ? "year" : "month"}`,
      // One-time reference: Omise refuses a second charge for the same payment.
      ref_id: p.id, metadata: { payment_id: p.id }, ...how,
    });
  } catch (err) {
    if (!(err instanceof OmiseRefused)) throw err;
    // A duplicate reference means an earlier try did go through: look for it before calling it failed.
    const earlier = await findCharge(p.id, new Date(Date.now() - 86_400_000).toISOString());
    if (!earlier) return fail(admin, p.id, err.code);
    made = earlier;
  }
  unwrap(await admin.rpc("attach_subscription_charge", { p_payment: p.id, p_charge: made.id }));
  return settle(admin, p, made);
}

async function fail(admin: Admin, paymentId: string, code: string) {
  unwrap(await admin.rpc("settle_subscription_payment", {
    p_payment: paymentId, p_charge: null as unknown as string, p_status: "failed", p_amount: 0, p_failure: code,
  }));
  return view(paymentId, "failed", code);
}

const findCharge = async (paymentId: string, since: string) =>
  (await chargesSince(since)).find((c) => c.metadata?.payment_id === paymentId) ?? null;

/** Pay a month or a year of a plan. Card payments may come back with the bank's page to visit first. */
export async function startPayment(db: Db, tenantId: string, body: PayBody): Promise<SubscriptionPayment> {
  if (!omiseReady()) throw new ApiError(503, "unavailable", "ยังไม่เปิดชำระเงินออนไลน์");
  const started = unwrap(await db.rpc("start_subscription_payment", {
    p_tenant: tenantId, p_plan: body.planKey, p_method: body.method, p_cycle: body.cycle, p_expected: body.amount,
  })) as unknown as Started;
  const p = { ...started, amount: Number(started.amount) };
  const admin = createAdminClient();
  if (body.method === "promptpay") return charge(admin, p, { source: { type: "promptpay" } });

  const return_uri = `${SITE.url}/t/${tenantId}/plan/pay?payment=${p.id}`;
  if (!body.autoRenew) return charge(admin, p, { card: body.token, return_uri });
  let customer;
  try {
    customer = await createCustomer(body.token, tenantId);
  } catch (err) {
    if (err instanceof OmiseRefused) return fail(admin, p.id, err.code);
    throw err;
  }
  const result = await charge(admin, p, { customer: customer.id, return_uri });
  const card = customer.cards.data[0];
  // Kept even while the bank confirms: renewals start only from a period that was paid.
  if (card && result.status !== "failed") {
    unwrap(await admin.rpc("save_subscription_card", { p_tenant: tenantId, p_customer: customer.id, p_brand: card.brand, p_last: card.last_digits }));
  }
  return result;
}

interface Stored { id: string; amount: number; status: string; charge_id: string | null; failure_code: string | null; created_at: string }

/** Ask Omise about an undecided payment and record the answer. */
async function refresh(admin: Admin, p: Stored): Promise<SubscriptionPayment> {
  if (p.status !== "pending") return view(p.id, p.status as SubscriptionPayment["status"], p.failure_code);
  if (p.charge_id) return settle(admin, { id: p.id, amount: Number(p.amount) }, await getCharge(p.charge_id));
  // The answer to our charge request was lost: find the charge, or give up once it can't still be on its way.
  const found = await findCharge(p.id, p.created_at);
  if (found) {
    unwrap(await admin.rpc("attach_subscription_charge", { p_payment: p.id, p_charge: found.id }));
    return settle(admin, { id: p.id, amount: Number(p.amount) }, found);
  }
  if (Date.now() - Date.parse(p.created_at) > 10 * 60_000) return fail(admin, p.id, "no_charge");
  return view(p.id, "pending", null);
}

const STORED = "id, amount, status, charge_id, failure_code, created_at";

/** The payer's view of a payment (RLS: the shop's owner), refreshed from Omise. */
export async function getPayment(db: Db, paymentId: string): Promise<SubscriptionPayment> {
  const p = unwrap(await db.from("subscription_payments").select(STORED).eq("id", paymentId).maybeSingle());
  if (!p) throw ApiError.notFound("ไม่พบรายการชำระ");
  return refresh(createAdminClient(), p as Stored);
}

/** A signed webhook named this charge: read it from Omise and record it. Unknown charges are ignored. */
export async function settleFromWebhook(chargeId: string): Promise<void> {
  const admin = createAdminClient();
  const p = unwrap(await admin.from("subscription_payments").select(STORED).eq("charge_id", chargeId).maybeSingle());
  if (p) await refresh(admin, p as Stored);
}

export async function setAutoRenew(db: Db, tenantId: string, on: boolean) {
  unwrap(await db.rpc("set_auto_renew", { p_tenant: tenantId, p_on: on }));
  return { on };
}

/** Daily job: settle payments left undecided (missed webhooks), then charge cards for periods about to end. */
export async function renewSubscriptions() {
  const admin = createAdminClient();
  const count = { settled: 0, charged: 0, failed: 0, undecided: 0 };
  const waiting = rows(await admin.from("subscription_payments").select(STORED).eq("status", "pending").order("created_at").limit(100));
  for (const p of waiting) {
    const r = await refresh(admin, p as Stored).catch(() => null);
    if (r && r.status !== "pending") count.settled++;
    else count.undecided++;
  }
  const due = unwrap(await admin.rpc("due_subscription_renewals", { p_limit: 50 })) as unknown as Array<Started & { customerId: string }>;
  for (const d of due) {
    // One shop's trouble must not stop the others; an unanswered charge is settled by the next run.
    const r = await charge(admin, { ...d, amount: Number(d.amount) }, { customer: d.customerId }).catch(() => null);
    if (!r || r.status === "pending") count.undecided++;
    else if (r.status === "successful") count.charged++;
    else count.failed++;
  }
  return count;
}
