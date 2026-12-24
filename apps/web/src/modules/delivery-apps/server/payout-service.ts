import "server-only";
import type { Database, Json } from "@rm/db";
import { DEFAULT_POLICY, type DeliveryApp } from "@rm/restaurant";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import type { DeliveryReportQuery, PayoutData, ReceivedBody, Statement, StatementBody } from "../schema";

type Db = SupabaseClient<Database>;

export async function getPayouts(db: Db, branchId: string, { from, to }: DeliveryReportQuery): Promise<PayoutData> {
  const [check, statements] = await Promise.all([
    db.rpc("delivery_check", { p_branch: branchId, p_from: from, p_to: to }),
    db.from("delivery_statements").select("id, app, file_name, columns, from_day, to_day, orders, net, received")
      .eq("branch_id", branchId).lte("from_day", to).gte("to_day", from).order("from_day", { ascending: false }).order("created_at", { ascending: false }),
  ]);
  return {
    ...(unwrap(check) as unknown as Omit<PayoutData, "statements">),
    statements: (unwrap(statements) ?? []).map((s) => ({
      id: s.id, app: s.app as DeliveryApp, fileName: s.file_name, columns: s.columns as Statement["columns"],
      from: s.from_day, to: s.to_day, orders: s.orders, net: s.net, received: s.received,
    })),
  };
}

/** Whether the branch's bills carry VAT, for the accountant's files. */
export async function branchHasVat(db: Db, branchId: string): Promise<boolean> {
  const branch = unwrap(await db.from("branches").select("settings").eq("id", branchId).maybeSingle());
  const settings = (branch?.settings ?? {}) as { billing?: { vatMode?: string } };
  return (settings.billing?.vatMode ?? DEFAULT_POLICY.vatMode) !== "none";
}

/** The headings chosen last time, per app. */
export async function getLastColumns(db: Db, branchId: string): Promise<Partial<Record<DeliveryApp, Statement["columns"]>>> {
  const rows = unwrap(await db.from("delivery_statements").select("app, columns").eq("branch_id", branchId).order("created_at", { ascending: false }).limit(30));
  return Object.fromEntries([...(rows ?? [])].reverse().map((r) => [r.app, r.columns]));
}

/** The database checks who may, the plan, the amounts, and that the file is new. */
export async function importStatement(db: Db, branchId: string, body: StatementBody) {
  return {
    id: unwrap(await db.rpc("import_delivery_statement", {
      p_id: body.id, p_branch: branchId, p_app: body.app, p_file_name: body.fileName, p_file_hash: body.fileHash, p_columns: body.columns, p_lines: body.lines as unknown as Json,
    })),
  };
}

export async function setReceived(db: Db, id: string, { received }: ReceivedBody): Promise<ReceivedBody> {
  // The generated type leaves out that null clears it.
  const { error } = await db.rpc("set_statement_received", { p_statement: id, p_amount: received as number });
  if (error) throw error;
  return { received };
}

export async function deleteStatement(db: Db, id: string) {
  const { error } = await db.rpc("delete_delivery_statement", { p_statement: id });
  if (error) throw error;
  return { id };
}
