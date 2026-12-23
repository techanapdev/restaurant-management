import { z } from "zod";
import { MENU_BUTTONS, type MenuButton } from "@rm/platform/line";
import { Id } from "@/lib/schemas";

export const TenantParams = z.object({ tenantId: Id });
export const TierParams = z.object({ tierId: Id });
export const MenuParams = z.object({ menuId: Id });

export const TierBody = z.object({
  name: z.string().trim().min(1, "ใส่ชื่อระดับ").max(30),
  /** Baht paid in 12 months. */
  minSpend: z.number().min(0).max(100_000_000).multipleOf(0.01),
  multiplier: z.number().min(1).max(5).multipleOf(0.01),
  perks: z.string().trim().max(300).nullable(),
  birthdayPromotionId: Id.nullable(),
});
export type TierBody = z.infer<typeof TierBody>;

export const MenuBody = z.object({
  /** Null: everyone without a menu of their level. */
  tierId: Id.nullable(),
  /** The drawn menu, already in Storage. */
  imagePath: z.string().max(200),
  buttons: z.array(z.enum(MENU_BUTTONS)).length(3).refine((b) => new Set(b).size === 3, "เลือกปุ่มไม่ซ้ำกัน"),
});
export type MenuBody = z.infer<typeof MenuBody>;

export interface Tier extends TierBody { id: string }
export interface LineMenu { id: string; tierId: string | null; imagePath: string; buttons: MenuButton[] }
export interface TiersPage {
  /** Lowest first. */
  tiers: Tier[];
  menus: LineMenu[];
  /** LINE Login with LIFF, and the messaging token: a menu needs both. */
  lineReady: boolean;
  shop: { name: string; coverPath: string | null; color: string; onColor: string };
}
export interface MenuSync { changed: number; more: boolean; failed: boolean }
