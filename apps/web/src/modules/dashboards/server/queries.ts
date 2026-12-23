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
    id: string; name: string; slug: string; status: string; plan: string; limit: number; managed_by: string;
    self_signup: boolean; via_partner: boolean;
    created_at: string; branches: number; orders_7d: number; has_owner: boolean;
  }>;
}

/** What the platform admin has to act on (migration 0028). Money is baht as numeric. */
export interface PlatformAttention {
  /** Database time the lists were read at; ages are measured from it. */
  now: string;
  setup: Array<{
    id: string; name: string; slug: string; status: string; created_at: string; days_waiting: number;
    owner_joined: boolean; invite_expires_at: string | null; branches: number; menu_items: number;
  }>;
  devices: Array<{
    branch_id: string; branch_name: string; tenant_id: string; tenant_name: string;
    bridges: number; bridge_seen_at: string | null; pos_devices: number; pos_seen_at: string | null; failed_prints_24h: number;
  }>;
  quiet: Array<{ id: string; name: string; slug: string; last_7d: number; prev_7d: number }>;
  sales_daily: Array<{ date: string; sales: number; bills: number }>;
  top_shops: Array<{ id: string; name: string; sales: number; bills: number }>;
  imports: Array<{
    id: string; tenant_id: string; tenant_name: string; source_system: string; created_at: string;
    approved: boolean; entities_applied: number; entities_total: number;
  }>;
  support: Array<{
    id: string; tenant_id: string; tenant_name: string; staff_name: string; role_key: string; reason: string;
    starts_at: string; expires_at: string; changes: number; last_change_at: string | null;
  }>;  partners: Array<{ id: string; name: string; commission_rate: number; shops: number; sales: number }>;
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

export async function platformAttention() {
  const supabase = await createClient();
  return unwrap(await supabase.rpc("platform_attention")) as unknown as PlatformAttention;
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
