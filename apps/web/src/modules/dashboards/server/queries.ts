import "server-only";
import { unwrap } from "@/lib/api/route";
import { createClient } from "@/lib/supabase/server";

export interface TopItem { name: string; qty: number; sales: number }
export interface PaymentShare { method: "cash" | "promptpay" | "card" | "transfer" | "other"; amount: number }

export interface BranchToday {
  since: string;
  sales: number;
  bills_paid: number;
  bills_open: number;
  open_sessions: number;
  guests_seated: number;
  pending_payments: number;
  kitchen_backlog: number;
  ready_to_serve: number;
  voided_items: number;
  staff_assigned: number;
  top_items: TopItem[];
  sales_same_time_yesterday: number;
  hourly: Array<{ hour: number; sales: number }>;
  payment_mix: PaymentShare[];
}

export interface BrandOverview {
  days: number;
  branches: Array<{ id: string; name: string; code: string; active: boolean; sales_today: number; sales_period: number; bills_period: number }>;
  top_items: TopItem[];
  daily: Array<{ date: string; sales: number; bills: number }>;
  previous_sales: number;
  payment_mix: PaymentShare[];
  quota: { used: number; limit: number; plan: string } | null;
}

export interface PlatformOverview {
  tenants_by_status: Record<string, number>;
  tenants_by_plan: Record<string, number>;
  partner_managed: number;
  branches_active: number;
  new_tenants_30d: number;
  orders_24h: number;
  active_support_grants: number;
  tenants: Array<{
    id: string; name: string; slug: string; status: string; plan: string; managed_by: string;
    created_at: string; branches: number; orders_7d: number; has_owner: boolean;
  }>;
}

// The RPCs return jsonb; these interfaces describe its shape (migrations 0004 and 0025).
export async function branchToday(branchId: string) {
  const supabase = await createClient();
  return unwrap(await supabase.rpc("branch_today", { p_branch: branchId })) as unknown as BranchToday | null;
}

export async function brandOverview(tenantId: string, days = 7) {
  const supabase = await createClient();
  return unwrap(await supabase.rpc("brand_overview", { p_tenant: tenantId, p_days: days })) as unknown as BrandOverview;
}

export async function platformOverview() {
  const supabase = await createClient();
  return unwrap(await supabase.rpc("platform_overview")) as unknown as PlatformOverview;
}

export async function tenantName(tenantId: string) {
  return (await tenantHeader(tenantId))?.name ?? null;
}

/** Name and whether the owner has opened the shop yet. */
export async function tenantHeader(tenantId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("tenants").select("name, opened_at").eq("id", tenantId).maybeSingle();
  return data ? { name: data.name, openedAt: data.opened_at } : null;
}

export async function branchName(branchId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("branches").select("name").eq("id", branchId).maybeSingle();
  return data?.name ?? null;
}
