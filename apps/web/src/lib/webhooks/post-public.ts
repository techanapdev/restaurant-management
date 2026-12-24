import "server-only";
import { lookup } from "node:dns";
import { request as http } from "node:http";
import { request as https } from "node:https";
import type { LookupFunction } from "node:net";
import { isPublicAddress, localReceiver, webhookUrlProblem } from "@rm/platform/webhooks";

const TIMEOUT_MS = 10_000;

/**
 * Looks the name up and connects only when every address it has is public. The connection uses the
 * addresses checked here, so a name can't point elsewhere between the check and the request.
 */
const publicOnly: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (err, found) => {
    if (err) return callback(err, []);
    if (found.length === 0 || !found.every((a) => isPublicAddress(a.address))) return callback(Object.assign(new Error("not public"), { code: "PRIVATE_ADDRESS" }), []);
    if (options.all) callback(null, found);
    else callback(null, found[0]!.address, found[0]!.family);
  });
};

/** Whether a shop may use this address; the reason in Thai when not. */
export function addressProblem(url: string): string | null {
  const local = localReceiver(process.env.WEBHOOK_LOCAL_RECEIVER);
  return local && URL.canParse(url) && new URL(url).origin === local ? null : webhookUrlProblem(url);
}

/**
 * POST to an address a shop typed in. Never follows a redirect, never reads the answer beyond its
 * status, and never reaches our own network.
 */
export function postPublic(url: string, headers: Record<string, string>, body: string): Promise<{ status: number | null; error: string | null }> {
  if (addressProblem(url)) return Promise.resolve({ status: null, error: "address" });
  const target = new URL(url);
  const local = target.protocol === "http:"; // only the stand-in passes the check above
  return new Promise((resolve) => {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const req = (local ? http : https)(target, {
      method: "POST", signal, agent: false, lookup: local ? undefined : publicOnly,
      headers: { ...headers, "content-type": "application/json", "content-length": Buffer.byteLength(body), "user-agent": "restaurant-webhooks/1" },
    }, (res) => {
      const status = res.statusCode ?? null;
      res.destroy();
      resolve({ status, error: status !== null && status >= 200 && status < 300 ? null : `http_${status}` });
    });
    req.on("error", (err: NodeJS.ErrnoException) => resolve({ status: null, error: signal.aborted ? "timeout" : (err.code ?? "network").toLowerCase().slice(0, 60) }));
    req.end(body);
  });
}
