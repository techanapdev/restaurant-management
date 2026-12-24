import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { unwrap } from "@/lib/api/route";
import { createAnonClient } from "@/lib/supabase/anon";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import type { BranchConnection, NoticeBody, ScreenBody, SystemNotice, SystemStatus } from "../schema";

type Db = SupabaseClient<Database>;

const FRESH_MS = 15_000;
const PATIENCE_MS = 4_000;
let last: { at: number; result: Promise<SystemStatus> } | null = null;

/** Each part asked directly. One answer serves everyone for 15 s, so a busy status page adds no load in an outage. */
export function systemStatus(): Promise<SystemStatus> {
  if (!last || Date.now() - last.at > FRESH_MS) last = { at: Date.now(), result: check() };
  return last.result;
}

async function check(): Promise<SystemStatus> {
  const db = createAnonClient();
  const signal = AbortSignal.timeout(PATIENCE_MS);
  const answers = (path: string) => fetch(`${SUPABASE_URL}${path}`, { headers: { apikey: SUPABASE_KEY }, signal, cache: "no-store" }).then((r) => r.ok, () => false);
  const [database, login, images, notices] = await Promise.all([
    db.rpc("health_check").abortSignal(signal).then((r) => r.data === true, () => false),
    answers("/auth/v1/health"),
    answers("/storage/v1/status"),
    db.rpc("system_notices_public").abortSignal(signal).then((r) => (r.error ? null : (r.data as unknown as SystemNotice[])), () => null),
  ]);
  return {
    checkedAt: new Date().toISOString(),
    parts: [{ key: "app", ok: true }, { key: "database", ok: database }, { key: "login", ok: login }, { key: "images", ok: images }],
    notices,
  };
}

export async function touchScreen(db: Db, branchId: string, body: z.infer<typeof ScreenBody>) {
  unwrap(await db.rpc("touch_branch_screen", { p_branch: branchId, p_screen: body.screen, p_device: body.deviceId }));
  return { ok: true };
}

export async function branchConnection(db: Db, branchId: string): Promise<BranchConnection> {
  return unwrap(await db.rpc("branch_connection_status", { p_branch: branchId })) as unknown as BranchConnection;
}

export async function listNotices(db: Db): Promise<SystemNotice[]> {
  return unwrap(await db.rpc("system_notices_public")) as unknown as SystemNotice[];
}

export async function saveNotice(db: Db, id: string | null, body: z.output<typeof NoticeBody>) {
  const saved = unwrap(await db.rpc("save_system_notice", {
    p_id: id as string /* null adds one */, p_title: body.title, p_detail: body.detail, p_severity: body.severity, p_resolved: body.resolved,
  }));
  last = null; // the status page shows it at once
  return { id: saved };
}
