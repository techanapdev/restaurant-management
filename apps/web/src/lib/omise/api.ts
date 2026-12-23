import "server-only";
import { isTestKeys, type OmiseCharge } from "@rm/platform/billing";
import { apiBase } from "@rm/platform/http";
import { ApiError } from "@/lib/api/errors";

/** Omise's API (OMISE_API_BASE_URL may point at a local stand-in for tests, nowhere else). */
const base = () => apiBase("https://api.omise.co", process.env.OMISE_API_BASE_URL);

/** The stand-in's address while testing on this machine, else undefined. */
export const omiseLocalBase = () => (base() === "https://api.omise.co" ? undefined : base());

/** Online payment is on only with a pair of test keys (docs/omise-setup.md). */
export const omiseReady = () => isTestKeys(process.env.OMISE_PUBLIC_KEY, process.env.OMISE_SECRET_KEY);
export const omisePublicKey = () => (omiseReady() ? process.env.OMISE_PUBLIC_KEY! : null);

/** Omise refused the request (a used token, a duplicate reference…). Nothing was charged by it. */
export class OmiseRefused extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(`Omise ${status} ${code}`);
    this.name = "OmiseRefused";
  }
}

async function call<T>(method: "GET" | "POST", path: string, body?: Record<string, unknown>): Promise<T> {
  if (!omiseReady()) throw new ApiError(503, "unavailable", "ยังไม่เปิดชำระเงินออนไลน์");
  const res = await fetch(base() + path, {
    method,
    headers: {
      authorization: `Basic ${Buffer.from(`${process.env.OMISE_SECRET_KEY}:`).toString("base64")}`,
      "omise-version": "2019-05-29",
      ...(body && { "content-type": "application/json" }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  }).catch(() => null);
  // No answer or a server error: the charge may or may not exist, so callers leave the payment undecided.
  if (!res || res.status >= 500) throw new ApiError(502, "unavailable", "ติดต่อระบบชำระเงินไม่ได้ ลองตรวจสถานะอีกครั้ง");
  const json = (await res.json().catch(() => null)) as (T & { code?: string }) | null;
  if (!res.ok || !json) throw new OmiseRefused(res.status, json?.code ?? "unknown");
  return json;
}

const id = (value: string) => encodeURIComponent(value);

export const createCharge = (input: Record<string, unknown>) => call<OmiseCharge>("POST", "/charges", input);
export const getCharge = (chargeId: string) => call<OmiseCharge>("GET", `/charges/${id(chargeId)}`);
/** Charges made since a time, oldest first. */
export const chargesSince = (iso: string) =>
  call<{ data: OmiseCharge[] }>("GET", `/charges?limit=100&order=chronological&from=${id(iso)}`).then((r) => r.data);

interface Customer { id: string; cards: { data: Array<{ brand: string; last_digits: string }> } }
export const createCustomer = (token: string, tenantId: string) =>
  call<Customer>("POST", "/customers", { card: token, description: `tenant ${tenantId}` });
