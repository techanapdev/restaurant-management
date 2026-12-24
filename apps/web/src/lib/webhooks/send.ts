import "server-only";
import { webhookHeaders } from "@rm/platform/webhooks";
import { reportError } from "@/lib/observability/report-error";
import { unwrap } from "@/lib/api/route";
import { createAdminClient } from "@/lib/supabase/admin";
import { postPublic } from "./post-public";

interface Taken { id: string; url: string; secret: string; event: string; at: string; data: unknown }
interface Result { id: string; status: number | null; error: string | null }

const PARALLEL = 8;

async function sendOne({ id, url, secret, event, at, data }: Taken): Promise<Result> {
  try {
    const body = JSON.stringify({ id, type: event, created_at: at, data });
    return { id, ...(await postPublic(url, await webhookHeaders({ secret, id, timestamp: Math.floor(Date.now() / 1000), body }), body)) };
  } catch {
    return { id, status: null, error: "internal" };
  }
}

/** Send what is waiting, whoever's it is. What fails waits in the database for a later run. */
export async function runWebhooks(limit = 100): Promise<{ sent: number; failed: number }> {
  const admin = createAdminClient();
  const queue = unwrap(await admin.rpc("take_webhooks", { p_limit: limit })) as unknown as Taken[];
  const results: Result[] = [];
  await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) results.push(await sendOne(next));
  }));
  if (results.length > 0) unwrap(await admin.rpc("finish_webhooks", { p_results: results as never }));
  const sent = results.filter((r) => r.error === null).length;
  return { sent, failed: results.length - sent };
}

export const purgeWebhooks = async () => unwrap(await createAdminClient().rpc("purge_webhook_deliveries"));

/** For after(): a sale or a day close never waits for, or fails with, another system. */
export async function sendWebhooks(): Promise<void> {
  try {
    await runWebhooks(20);
  } catch (error) {
    await reportError({ error, source: "api", requestId: crypto.randomUUID(), method: "AFTER", path: "webhooks" });
  }
}
