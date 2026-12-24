export type EmailOutcome =
  /** The provider took it, now or by an earlier try with the same key. */
  | { kind: 'sent' }
  /** Refused: this email can't be sent; others still can. */
  | { kind: 'failed'; error: string }
  /** Too many at once: not sent, try again after a moment. */
  | { kind: 'slow' }
  /** No clear answer: it may have been sent. Only the same key is safe. */
  | { kind: 'unknown' }
  /** Nothing can be sent until somebody fixes it. */
  | { kind: 'stop'; reason: 'setup' | 'quota' };

/** What Resend's answer to one email means (https://resend.com/docs/api-reference/errors). `name` is its error code. */
export function resendOutcome(status: number | null, name = ''): EmailOutcome {
  if (status === null || status >= 500) return { kind: 'unknown' };
  if (status >= 200 && status < 300) return { kind: 'sent' };
  // The key was used within 24 hours for this email with another text (the post was edited since): that one went out.
  if (status === 409) return name === 'invalid_idempotent_request' ? { kind: 'sent' } : { kind: 'unknown' };
  if (status === 429) return name.endsWith('quota_exceeded') ? { kind: 'stop', reason: 'quota' } : { kind: 'slow' };
  if (status === 401 || status === 403) return { kind: 'stop', reason: 'setup' }; // key, or a domain not verified
  // Only the code: Resend's message may repeat the address.
  return { kind: 'failed', error: /^[a-z_]{1,60}$/.test(name) ? name : `http_${status}` };
}

const WINDOW_SECONDS = 5 * 60;

/**
 * Whether Resend sent this webhook. It signs with Svix: HMAC-SHA256 of "<id>.<timestamp>.<raw body>" with the
 * Base64 part of the "whsec_…" secret. The header lists several signatures while the secret is rotated.
 */
export async function isResendWebhook({ secret, id, timestamp, signature, body, nowSeconds }: {
  secret: string; id: string | null; timestamp: string | null; signature: string | null; body: string; nowSeconds: number;
}): Promise<boolean> {
  if (!secret.startsWith('whsec_') || secret.length < 20 || !id || !signature || !timestamp || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > WINDOW_SECONDS) return false;
  const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  try {
    const key = await crypto.subtle.importKey('raw', bytes(secret.slice(6)), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const signed = new TextEncoder().encode(`${id}.${timestamp}.${body}`);
    for (const s of signature.split(' ').slice(0, 10)) {
      // subtle.verify compares in constant time.
      if (/^v1,[A-Za-z0-9+/]{43}=$/.test(s) && (await crypto.subtle.verify('HMAC', key, bytes(s.slice(3)), signed))) return true;
    }
  } catch { /* a secret that is not Base64 */ }
  return false;
}

export interface EmailStop { reason: 'bounce' | 'complaint'; addresses: string[]; /** Our id of the send, for news. */ sendId: string | null }

/** The addresses an event says never to send to again; null for any other event, a full mailbox included. */
export function stopFromEvent(event: unknown): EmailStop | null {
  const { type, data } = (event ?? {}) as { type?: unknown; data?: { to?: unknown; tags?: unknown; bounce?: { type?: unknown } } };
  const bounced = type === 'email.suppressed' || (type === 'email.bounced' && (data?.bounce?.type === undefined || data.bounce.type === 'Permanent'));
  if (!bounced && type !== 'email.complained') return null;
  const addresses = (Array.isArray(data?.to) ? data.to : []).filter((a): a is string => typeof a === 'string' && a.length <= 254);
  const send = (data?.tags as { send?: unknown } | undefined)?.send;
  return addresses.length === 0 ? null : {
    reason: bounced ? 'bounce' : 'complaint', addresses,
    sendId: typeof send === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(send) ? send : null,
  };
}
