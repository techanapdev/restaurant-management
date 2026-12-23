import "server-only";
import type { Database } from "@rm/db";
import { baht, toBaht, type OfflineTable } from "@rm/restaurant";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import type { OfflinePaymentBody, OfflinePaymentResult, OfflinePaymentRow, ResolveInput, SnapshotDto } from "../schema";

type Db = SupabaseClient<Database>;

/** Open tables and bill rules for computing bills offline (bill.settle; no customers, no totals). Baht become satang here. */
export async function getSnapshot(db: Db, branchId: string, userId: string): Promise<SnapshotDto> {
  const s = unwrap(await db.rpc("offline_cash_snapshot", { p_branch: branchId })) as unknown as Omit<SnapshotDto, "userId">;
  const rule = <R extends { kind: string; value: number }>(r: R) => ({ ...r, value: r.kind === "percent" ? Number(r.value) : baht(r.value) });
  return {
    userId, tenantId: s.tenantId, branchId: s.branchId, shopName: s.shopName, branchName: s.branchName,
    policy: s.policy, acceptsCash: s.acceptsCash, drawer: s.drawer,
    tables: s.tables.map(({ discount: d, ...t }): OfflineTable => ({
      ...t,
      discount: d && {
        points: d.points,
        manual: baht(d.manual),
        preset: d.preset && rule(d.preset),
        promotion: d.promotion && {
          ...rule(d.promotion),
          maxDiscount: d.promotion.maxDiscount === null ? null : baht(d.promotion.maxDiscount),
          minSubtotal: baht(d.promotion.minSubtotal),
        },
      },
      lines: t.lines.map((l) => ({ ...l, qty: Number(l.qty), unitPrice: baht(l.unitPrice), amount: baht(l.amount) })),
    })),
  };
}

/** Cash taken offline becomes a normal bill and payment, or waits for a manager. The database computes it again. */
export async function syncOfflinePayment(db: Db, branchId: string, p: OfflinePaymentBody): Promise<OfflinePaymentResult> {
  const { total, tendered, lines, ...rest } = p;
  return unwrap(await db.rpc("sync_offline_payment", {
    p_payment: {
      ...rest, branchId, amount: toBaht(total), tendered: toBaht(tendered),
      lines: lines.map((l) => ({ ...l, unitPrice: toBaht(l.unitPrice) })),
    },
  })) as unknown as OfflinePaymentResult;
}

export async function listOfflinePayments(db: Db, branchId: string): Promise<OfflinePaymentRow[]> {
  return unwrap(await db.rpc("branch_offline_payments", { p_branch: branchId })) as unknown as OfflinePaymentRow[];
}

export async function resolveOfflinePayment(db: Db, id: string, body: ResolveInput): Promise<OfflinePaymentResult> {
  return unwrap(await db.rpc("resolve_offline_payment", {
    p_id: id, p_action: body.action, p_note: body.note, p_shortfall: body.action === "accept" ? body.shortfall : undefined,
  })) as unknown as OfflinePaymentResult;
}
