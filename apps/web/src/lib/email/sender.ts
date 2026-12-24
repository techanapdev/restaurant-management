import "server-only";
import { isEmailAddress, resendOutcome, type EmailContent, type EmailOutcome } from "@rm/platform/email";
import { apiBase } from "@rm/platform/http";

export interface OutgoingEmail extends EmailContent {
  /** The shop's name; the address is the server's. */
  from: string;
  to: string;
  headers: Record<string, string>;
  /** The same key within a day never sends twice. */
  key: string;
  /** Comes back with bounces and complaints. ASCII letters, digits, - and _. */
  tags?: Record<string, string>;
}

/** Everything the app asks of an email provider. To change provider, write another one of these and its webhook. */
export interface EmailSender {
  /** The configured sending address. */
  address: string;
  send(email: OutgoingEmail): Promise<EmailOutcome>;
}

/**
 * Resend (docs/email-setup.md). Null until the key, the sending address and the webhook secret are all set:
 * without the webhook nobody would hear about bounces. RESEND_API_BASE_URL may point at a local stand-in, nowhere else.
 */
export function emailSender(): EmailSender | null {
  const { RESEND_API_KEY: key, RESEND_WEBHOOK_SECRET: hook, EMAIL_FROM: address } = process.env;
  if (!key || !hook || !address || !isEmailAddress(address)) return null;
  const url = `${apiBase("https://api.resend.com", process.env.RESEND_API_BASE_URL)}/emails`;
  return {
    address,
    async send({ from, to, subject, html, text, headers, key: idempotencyKey, tags = {} }) {
      const res = await fetch(url, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "idempotency-key": idempotencyKey },
        body: JSON.stringify({ from, to: [to], subject, html, text, headers, tags: Object.entries(tags).map(([name, value]) => ({ name, value })) }),
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      }).catch(() => null);
      const answer = res && !res.ok ? ((await res.json().catch(() => null)) as { name?: string } | null) : null;
      return resendOutcome(res?.status ?? null, answer?.name);
    },
  };
}

export const emailReady = () => emailSender() !== null;
