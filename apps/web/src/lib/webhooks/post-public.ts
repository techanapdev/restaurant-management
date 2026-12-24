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

interface Answer { status: number | null; error: string | null; body: string }

/**
 * A request to an address someone else gave us. Never follows a redirect, never reads more than
 * `maxBytes` of the answer, and never reaches our own network.
 */
function publicRequest(url: string, { method, headers, body, maxBytes }: { method: "GET" | "POST"; headers: Record<string, string>; body?: string; maxBytes: number }): Promise<Answer> {
  if (addressProblem(url)) return Promise.resolve({ status: null, error: "address", body: "" });
  const target = new URL(url);
  const local = target.protocol === "http:"; // only the stand-in passes the check above
  return new Promise((resolve) => {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const req = (local ? http : https)(target, {
      method, signal, agent: false, lookup: local ? undefined : publicOnly, headers: { ...headers, "user-agent": "restaurant-webhooks/1" },
    }, (res) => {
      const status = res.statusCode ?? null;
      const error = status !== null && status >= 200 && status < 300 ? null : `http_${status}`;
      if (error || maxBytes === 0) {
        res.destroy();
        return resolve({ status, error, body: "" });
      }
      const parts: Buffer[] = [];
      let size = 0;
      res.on("data", (part: Buffer) => {
        size += part.length;
        parts.push(part);
        if (size > maxBytes) {
          resolve({ status, error: "too_large", body: "" });
          res.destroy();
        }
      });
      res.on("end", () => resolve({ status, error: null, body: Buffer.concat(parts).toString("utf8") }));
      res.on("error", () => resolve({ status, error: signal.aborted ? "timeout" : "network", body: "" }));
    });
    req.on("error", (err: NodeJS.ErrnoException) => resolve({ status: null, error: signal.aborted ? "timeout" : (err.code ?? "network").toLowerCase().slice(0, 60), body: "" }));
    req.end(body);
  });
}

/** POST to an address a shop typed in; only the status of the answer counts. */
export async function postPublic(url: string, headers: Record<string, string>, body: string): Promise<{ status: number | null; error: string | null }> {
  const { status, error } = await publicRequest(url, { method: "POST", headers: { ...headers, "content-type": "application/json", "content-length": String(Buffer.byteLength(body)) }, body, maxBytes: 0 });
  return { status, error };
}

/** A small JSON document at a public address; null when there is none. */
export async function getPublicJson(url: string): Promise<unknown> {
  const { error, body } = await publicRequest(url, { method: "GET", headers: { accept: "application/json" }, maxBytes: 64 * 1024 });
  if (error) return null;
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}
