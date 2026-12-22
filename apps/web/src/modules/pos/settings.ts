// Plain values shared by client and server, kept apart from schema.ts so client bundles do not pull in zod.

export const DEFAULT_BILLING = { vatMode: "inclusive", vatRate: 0.07, serviceChargeRate: 0 } as const satisfies {
  vatMode: "none" | "inclusive" | "exclusive";
  vatRate: number;
  serviceChargeRate: number;
};

export const DEFAULT_PAY_TIMING = { dine_in: "after", takeaway: "before" } as const;

/**
 * Who pays first for a counter order. A config cached offline before this
 * setting existed has none, or only part of it: fall back to the defaults.
 */
export function counterPayTiming(saved: unknown, channel: "dine_in" | "takeaway"): "before" | "after" {
  const v = saved && typeof saved === "object" ? (saved as Record<string, unknown>)[channel] : undefined;
  return v === "before" || v === "after" ? v : DEFAULT_PAY_TIMING[channel];
}
