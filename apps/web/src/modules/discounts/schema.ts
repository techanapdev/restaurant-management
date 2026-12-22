import { z } from "zod";
import { Id } from "@/lib/schemas";

export const TenantParams = z.object({ tenantId: Id });
export const PresetParams = z.object({ presetId: Id });

export const PresetBody = z
  .object({
    name: z.string().trim().min(1).max(40),
    kind: z.enum(["percent", "amount"]),
    /** Percent (0–100] or baht. */
    value: z.number().positive().max(100000).multipleOf(0.01),
    active: z.boolean().default(true),
    sort: z.number().int().min(0).max(999).default(0),
  })
  .refine((p) => p.kind !== "percent" || p.value <= 100, { message: "เปอร์เซ็นต์ต้องไม่เกิน 100", path: ["value"] });
export type PresetBody = z.input<typeof PresetBody>;

export const LoyaltyBody = z.object({
  enabled: z.boolean(),
  /** Baht spent for 1 point. */
  bahtPerPoint: z.number().positive().max(100000).multipleOf(0.01),
  /** Baht one point takes off. */
  pointValue: z.number().positive().max(100000).multipleOf(0.01),
  minRedeem: z.number().int().min(1).max(1_000_000),
});
export type LoyaltyBody = z.infer<typeof LoyaltyBody>;

export interface Preset extends z.infer<typeof PresetBody> { id: string }

export interface DiscountSettings {
  presets: Preset[];
  loyalty: LoyaltyBody | null;
  canEditPresets: boolean;
  canEditLoyalty: boolean;
}
