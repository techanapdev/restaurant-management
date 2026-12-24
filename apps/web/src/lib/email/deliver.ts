import "server-only";
import type { EmailOutcome } from "@rm/platform/email";
import type { EmailSender, OutgoingEmail } from "./sender";

/** Resend takes 10 requests a second from the whole team; stay under it. */
const PER_SECOND = 8;
const SLOW_TRIES = 3;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface EmailRound { sent: number; failed: number; more: boolean; stopped: "setup" | "quota" | "busy" | null }
interface EmailResult { id: string; status: "sent" | "failed" | "queued" | "skipped"; error: string | null }

/**
 * Send one email each, a few at a time. An email without a clear answer has no result: it stays "sending"
 * and is tried again later under the same key. After a stop, the rest go back to the queue.
 */
export async function deliverEmails(sender: EmailSender, emails: Array<{ id: string; email: OutgoingEmail }>): Promise<{ results: EmailResult[]; stopped: EmailRound["stopped"] }> {
  const results: EmailResult[] = [];
  let stopped: EmailRound["stopped"] = null;
  const one = async ({ id, email }: (typeof emails)[number]) => {
    let out: EmailOutcome = { kind: "slow" };
    for (let n = 0; n < SLOW_TRIES && out.kind === "slow"; n++) {
      if (n > 0) await pause(1000 * n);
      out = await sender.send(email);
    }
    if (out.kind === "sent") results.push({ id, status: "sent", error: null });
    else if (out.kind === "failed") results.push({ id, status: "failed", error: out.error });
    else {
      stopped = out.kind === "stop" ? out.reason : (stopped ?? "busy");
      if (out.kind !== "unknown") results.push({ id, status: "queued", error: null });
    }
  };
  for (let i = 0; i < emails.length; i += PER_SECOND) {
    const group = emails.slice(i, i + PER_SECOND);
    if (stopped) results.push(...group.map(({ id }) => ({ id, status: "queued" as const, error: null })));
    else await Promise.all([...group.map(one), i + PER_SECOND < emails.length ? pause(1000) : null]);
  }
  return { results, stopped };
}
