import "server-only";
import type { FlexMessage, PushOutcome } from "@rm/platform/line";
import { pushLineMessage } from "./api";

const PARALLEL = 10;
const TRIES = 2;

/** One round of sending. `stopped`: nothing more can be sent until the owner fixes it. */
export interface SendRound { sent: number; failed: number; more: boolean; stopped: "token" | "quota" | null }
export interface SendResult { id: string; status: "sent" | "failed" | "queued"; error: string | null }

/**
 * Push one message to each member of a batch (its id is LINE's retry key). When LINE
 * refuses the token or the quota is used up, the rest go back to the queue.
 */
export async function deliverBatch<S extends { id: string; to: string }>(
  token: string | null, sends: S[], message: (send: S) => FlexMessage,
): Promise<{ results: SendResult[]; stopped: SendRound["stopped"] }> {
  let stopped: SendRound["stopped"] = token ? null : "token";
  const results: SendResult[] = [];
  const queue = [...sends];
  const worker = async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      if (stopped || !token) {
        results.push({ id: s.id, status: "queued", error: null });
        continue;
      }
      let outcome: PushOutcome = { kind: "retry", error: "not_tried" };
      for (let n = 0; n < TRIES && outcome.kind === "retry"; n++) {
        if (n > 0) await new Promise((r) => setTimeout(r, 500));
        outcome = await pushLineMessage(token, s.to, message(s), s.id);
      }
      if (outcome.kind === "stop") {
        stopped = outcome.reason;
        results.push({ id: s.id, status: "queued", error: null });
      } else {
        results.push({ id: s.id, status: outcome.kind === "sent" ? "sent" : "failed", error: outcome.kind === "sent" ? null : outcome.error });
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return { results, stopped };
}

export const roundOf = (results: SendResult[], stopped: SendRound["stopped"], fullBatch: boolean): SendRound => ({
  sent: results.filter((r) => r.status === "sent").length,
  failed: results.filter((r) => r.status === "failed").length,
  more: !stopped && fullBatch,
  stopped,
});
