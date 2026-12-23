import "server-only";
import { unwrap } from "@/lib/api/route";
import { createAdminClient } from "@/lib/supabase/admin";
import { linkRichMenu } from "./api";

/*
 * Keep each member's menu in LINE at their level. The database says who has the wrong one; we tell LINE and
 * write down what it took. Runs after a bill, when a member opens their page, from the shop's screen and daily.
 */
type Admin = ReturnType<typeof createAdminClient>;
const BATCH = 500;

/** One round. `failed`: LINE did not take it (the next run tries again). */
export async function syncMenus(admin: Admin, tenantId: string, customerId?: string): Promise<{ changed: number; more: boolean; failed: boolean }> {
  const due = unwrap(await admin.rpc("line_menu_changes", { p_tenant: tenantId, p_customer: customerId, p_limit: BATCH })) as unknown as
    Array<{ customerId: string; to: string; menu: string | null }>;
  if (due.length === 0) return { changed: 0, more: false, failed: false };
  const token = unwrap(await admin.rpc("line_message_token", { p_tenant: tenantId }));
  if (!token) return { changed: 0, more: false, failed: true };
  let changed = 0;
  let failed = false;
  for (const menu of new Set(due.map((d) => d.menu))) {
    const group = due.filter((d) => d.menu === menu);
    if (!(await linkRichMenu(token, menu, group.map((d) => d.to)))) {
      failed = true;
      continue;
    }
    unwrap(await admin.rpc("line_menu_linked", { p_tenant: tenantId, p_menu: menu as string /* null: none */, p_customers: group.map((d) => d.customerId) }));
    changed += group.length;
  }
  return { changed, more: due.length === BATCH && !failed, failed };
}

/** Nobody waits for these: a failure is logged and the daily run catches up. */
async function quietly(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (err) {
    console.error(JSON.stringify({ level: "warn", event: "line_menu_sync_failed", code: (err as { code?: string }).code ?? null }));
  }
}

/** After a bill was paid or cancelled. */
export const menuAfterBill = (by: { billId: string } | { paymentId: string }) => quietly(async () => {
  const admin = createAdminClient();
  const billId = "billId" in by ? by.billId : unwrap(await admin.from("payments").select("bill_id").eq("id", by.paymentId).maybeSingle())?.bill_id;
  if (!billId) return;
  const bill = unwrap(await admin.from("bills").select("tenant_id, customer_id").eq("id", billId).maybeSingle());
  if (bill?.customer_id) await syncMenus(admin, bill.tenant_id, bill.customer_id);
});

/** After a member opened their page. */
export const menuForLineUser = (tenantId: string, lineUserId: string) => quietly(async () => {
  const admin = createAdminClient();
  const c = unwrap(await admin.from("customers").select("id").eq("tenant_id", tenantId).eq("line_user_id", lineUserId).maybeSingle());
  if (c) await syncMenus(admin, tenantId, c.id);
});

/** Daily: levels also change as a year goes by. */
export async function syncAllMenus() {
  const admin = createAdminClient();
  const rows = [...(unwrap(await admin.from("line_menus").select("tenant_id").not("tier_id", "is", null)) ?? []), ...(unwrap(await admin.from("line_menu_links").select("tenant_id").not("rich_menu_id", "is", null).limit(1000)) ?? [])];
  let changed = 0;
  let failed = 0;
  for (const tenantId of new Set(rows.map((r) => r.tenant_id))) {
    for (let more = true, n = 0; more && n < 20; n++) {
      const r = await syncMenus(admin, tenantId).catch(() => ({ changed: 0, more: false, failed: true }));
      changed += r.changed;
      more = r.more;
      if (r.failed) failed++;
    }
  }
  return { changed, failed };
}
