import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { SITE } from "@/lib/site";

const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

/** What the database keeps of a link's token. */
export const tokenHash = sha256;
/** Same as app.email_hash in the database. */
export const addressHash = (email: string) => sha256(email.trim().toLowerCase());

export const newToken = () => randomBytes(32).toString("base64url");

/**
 * The token of a member's "stop" link. Made from a server secret, not at random: an email sent again after no
 * answer must be the very same email. The database keeps the hash, so links go on working after the key changes.
 */
export const stopToken = (customerId: string, email: string) =>
  createHmac("sha256", process.env.RESEND_API_KEY ?? "").update(`stop-link:${customerId}:${email}`).digest("base64url");

export const confirmUrl = (token: string) => `${SITE.url}/email/confirm/${token}`;
/** For people: a page with a button. */
export const stopUrl = (token: string) => `${SITE.url}/email/stop/${token}`;
/** For mail programs: posting here stops at once. */
export const oneClickUrl = (token: string) => `${SITE.url}/api/v1/email/unsubscribe/${token}`;
