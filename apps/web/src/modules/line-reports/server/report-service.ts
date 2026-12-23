import "server-only";
import type { Database } from "@rm/db";
import { reportMessage, type PushOutcome, type ReportData } from "@rm/platform/line";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import { pushLineMessage } from "@/lib/line/api";
import { lineSender } from "@/lib/line/shop";
import { createAdminClient } from "@/lib/supabase/admin";
import { failureText } from "../lib/failure";
import type { TestResult } from "../schema";

type Admin = ReturnType<typeof createAdminClient>;
interface Taken { id: string; tenantId: string; chatId: string; to: string; kind: "close" | "daily" | "test"; date: string; dayCloseId: string | null }
interface Outcome { id: string; status: "sent" | "failed" | "queued"; error: string | null }

const PARALLEL = 8;

/*
 * The database queues a message when a branch closes and says what each chat may see; here
 * it is written and handed to LINE. Anything not sent stays queued for the next job run.
 */

async function deliver(admin: Admin, batch: Taken[]): Promise<Outcome[]> {
  const senders = new Map<string, ReturnType<typeof lineSender>>();
  const senderOf = (tenantId: string) => {
    const known = senders.get(tenantId) ?? lineSender(admin, tenantId);
    senders.set(tenantId, known);
    return known;
  };
  const one = async (r: Taken): Promise<Outcome> => {
    try {
      const { token, look } = await senderOf(r.tenantId);
      if (!token) return { id: r.id, status: "queued", error: "token" };
      const data = unwrap(await admin.rpc("line_report_data", { p_chat: r.chatId, p_date: r.date, p_day_close: r.dayCloseId ?? undefined })) as unknown as ReportData | null;
      if (!data) return { id: r.id, status: "failed", error: "unlinked" };
      const outcome: PushOutcome = await pushLineMessage(token, r.to, reportMessage(look, data, { test: r.kind === "test" }), r.id);
      if (outcome.kind === "sent") return { id: r.id, status: "sent", error: null };
      if (outcome.kind === "failed") return { id: r.id, status: "failed", error: outcome.error };
      return { id: r.id, status: "queued", error: outcome.kind === "stop" ? outcome.reason : outcome.error };
    } catch {
      return { id: r.id, status: "queued", error: "internal" };
    }
  };
  const queue = [...batch];
  const results: Outcome[] = [];
  await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, async () => {
    for (let r = queue.shift(); r; r = queue.shift()) results.push(await one(r));
  }));
  if (results.length > 0) unwrap(await admin.rpc("finish_line_reports", { p_results: results as never }));
  return results;
}

const take = async (admin: Admin, args: { p_limit: number; p_day_close?: string; p_report?: string }) =>
  unwrap(await admin.rpc("take_line_reports", args)) as unknown as Taken[];

/** Send the messages a day close queued. Runs after the response: LINE never slows or fails a close. */
export async function sendCloseReports(dayCloseId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    await deliver(admin, await take(admin, { p_limit: 50, p_day_close: dayCloseId }));
  } catch {
    console.error(JSON.stringify({ level: "warn", event: "line_reports_deferred", dayCloseId }));
  }
}

/** The owner's "send a test": tells at once whether LINE took it. */
export async function sendTest(db: SupabaseClient<Database>, chatId: string): Promise<TestResult> {
  const id = unwrap(await db.rpc("queue_line_test", { p_chat: chatId }));
  if (!id) return { status: "queued", message: failureText(null) };
  const admin = createAdminClient();
  const [result] = await deliver(admin, await take(admin, { p_limit: 1, p_report: id }));
  return { status: result?.status ?? "queued", message: result && result.status !== "sent" ? failureText(result.error) : null };
}

/** The job: round-ups whose time came, and whatever is still waiting. */
export async function runLineReports() {
  const admin = createAdminClient();
  const queued = unwrap(await admin.rpc("queue_daily_line_reports"));
  const results = await deliver(admin, await take(admin, { p_limit: 100 }));
  const count = (status: Outcome["status"]) => results.filter((r) => r.status === status).length;
  return { queued, sent: count("sent"), failed: count("failed"), waiting: count("queued") };
}
