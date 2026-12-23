/** Everything `platform_finance()` returns; amounts in baht. */
export type ShopState = "paying" | "grace" | "lapsed" | "trial" | "trial_ended" | "unbilled" | "partner" | "stopped";

export interface PlatformFinance {
  now: string;
  states: Partial<Record<ShopState, { shops: number; monthly: number }>>;
  plans: Array<{ plan: string; shops: number; monthly: number }>;
  received: Array<{ month: string; amount: number }>;
  firstDue: Array<{ month: string; yearly: boolean; auto: number; manual: number; trial: number }>;
  windows: Array<{ days: number; shops: number; amount: number }>;
  upcoming: Array<{ id: string; name: string; plan: string; amount: number; dueAt: string; auto: boolean; trial: boolean }>;
  late: Array<{ id: string; name: string; plan: string; amount: number; state: "grace" | "lapsed" | "trial_ended"; since: string }>;
  lapsed30: number;
  partners: Array<{ id: string; name: string; rate: number; shops: number; billedByThem: number; earnedMonth: number; earnedTotal: number }>;
}
