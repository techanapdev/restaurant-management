import "server-only";
import { createClient } from "@/lib/supabase/server";

export interface TopItem { name: string; qty: number }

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
}

export interface BrandOverview {
  days: number;
  branches: Array<{ id: string; name: string; code: string; active: boolean; sales_today: number; sales_period: number; bills_period: number }>;
  top_items: TopItem[];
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

async function rpc<T>(fn: "branch_today" | "brand_overview" | "platform_overview", args?: Record<string, unknown>): Promise<T> {
  const supabase = await createClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await supabase.rpc(fn, args as any);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}

export const branchToday = (branchId: string) => rpc<BranchToday | null>("branch_today", { p_branch: branchId });
export const brandOverview = (tenantId: string, days = 7) =>
  rpc<BrandOverview>("brand_overview", { p_tenant: tenantId, p_days: days });
export const platformOverview = () => rpc<PlatformOverview>("platform_overview");

export async function tenantName(tenantId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("tenants").select("name").eq("id", tenantId).maybeSingle();
  return data?.name ?? null;
}

export async function branchName(branchId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("branches").select("name").eq("id", branchId).maybeSingle();
  return data?.name ?? null;
}
