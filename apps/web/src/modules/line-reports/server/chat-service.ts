import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rows, unwrap } from "@/lib/api/route";
import type { ChatBody, LineChat, LineReportSettings } from "../schema";

type Db = SupabaseClient<Database>;

/** Who gets the shop's reports (RLS: the owner). LINE's own ids are never readable. */
export async function getReportSettings(db: Db, tenantId: string): Promise<LineReportSettings> {
  const [line, branches, chats] = await Promise.all([
    db.from("line_settings").select("token_set_at, secret_set_at").eq("tenant_id", tenantId).maybeSingle(),
    db.from("branches").select("id, name").eq("tenant_id", tenantId).eq("active", true).order("name"),
    db.from("line_chats")
      .select("id, label, kind, linked_at, link_code, code_expires_at, all_branches, on_close, daily_at, answers, show_sales, show_cash, line_chat_branches(branch_id), line_reports(status, error, created_at)")
      .eq("tenant_id", tenantId).order("created_at")
      .order("created_at", { referencedTable: "line_reports", ascending: false }).limit(1, { referencedTable: "line_reports" }),
  ]);
  const l = unwrap(line);
  return {
    tokenSet: Boolean(l?.token_set_at),
    secretSetAt: l?.secret_set_at ?? null,
    branches: rows(branches),
    chats: rows(chats).map((c): LineChat => {
      const last = c.line_reports[0];
      return {
        id: c.id, label: c.label, kind: c.kind as LineChat["kind"], linkedAt: c.linked_at,
        code: c.link_code && c.code_expires_at ? { value: c.link_code, expiresAt: c.code_expires_at } : null,
        branchIds: c.all_branches ? null : c.line_chat_branches.map((b) => b.branch_id),
        onClose: c.on_close, dailyAt: c.daily_at?.slice(0, 5) ?? null, answers: c.answers, showSales: c.show_sales, showCash: c.show_cash,
        lastReport: last ? { status: last.status as "sent", error: last.error, at: last.created_at } : null,
      };
    }),
  };
}

/** Kept in Supabase Vault by the database; replaced or removed, never read back. */
export async function saveSecret(db: Db, tenantId: string, secret: string | null) {
  unwrap(await db.rpc("save_line_secret", { p_tenant: tenantId, p_secret: secret as string }));
  return { tenantId };
}

export async function saveChat(db: Db, tenantId: string, c: ChatBody) {
  // null has a meaning for these; the generated types mark every argument required.
  const id = unwrap(await db.rpc("save_line_chat", {
    p_tenant: tenantId, p_id: c.id as string, p_label: c.label, p_branches: c.branchIds as string[], p_on_close: c.onClose,
    p_daily_at: c.dailyAt as string, p_answers: c.answers, p_show_sales: c.showSales, p_show_cash: c.showCash,
  }));
  return { id };
}

export async function renewCode(db: Db, chatId: string) {
  unwrap(await db.rpc("renew_line_code", { p_chat: chatId }));
  return { id: chatId };
}

export async function removeChat(db: Db, chatId: string) {
  unwrap(await db.rpc("remove_line_chat", { p_chat: chatId }));
  return { id: chatId };
}
