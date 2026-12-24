import type { MenuTimeCover } from "@rm/restaurant";
import { z } from "zod";
import { Id } from "@/lib/schemas";

export const MenuItemParams = z.object({ itemId: Id });

/** Path of an uploaded photo: <tenant>/<item>/<file>.webp (checked again by the database). */
export const MenuImageBody = z.object({ path: z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,80}$/) });
export type MenuImageBody = z.infer<typeof MenuImageBody>;

export const TenantParams = z.object({ tenantId: Id });
export const ModifierGroupParams = z.object({ groupId: Id });

export const ModifierGroupBody = z
  .object({
    name: z.string().trim().min(1).max(60),
    minSelect: z.number().int().min(0).max(10),
    maxSelect: z.number().int().min(1).max(20),
    options: z
      .array(z.object({ id: Id.optional(), name: z.string().trim().min(1).max(60), price: z.number().min(0).max(100000) }))
      .min(1)
      .max(30),
    /** Menu items that use this group (all of them; others are unlinked). */
    itemIds: z.array(Id).max(500),
  })
  .refine((g) => g.maxSelect >= g.minSelect, { message: "เลือกได้สูงสุดต้องไม่น้อยกว่าขั้นต่ำ", path: ["maxSelect"] })
  .refine((g) => g.maxSelect <= g.options.length, { message: "เลือกได้สูงสุดเกินจำนวนตัวเลือก", path: ["maxSelect"] });
export type ModifierGroupBody = z.infer<typeof ModifierGroupBody>;

export interface ModifierGroupEdit extends ModifierGroupBody {
  id: string;
  options: Array<{ id: string; name: string; price: number }>;
}

export interface MenuItemRef {
  id: string;
  name: string;
  category: string | null;
}

/** Baht, 2 decimals; null means "same as the dine-in price". */
const Price = z.number().min(0).max(100000).multipleOf(0.01);

export const MenuItemBody = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).nullish(),
  categoryId: Id.nullable(),
  /** Dine-in (base) price. */
  price: Price,
  takeawayPrice: Price.nullable(),
  deliveryPrice: Price.nullable(),
  stationKey: z.string().trim().regex(/^[a-z0-9_-]{1,30}$/).nullable(),
  active: z.boolean(),
});
export type MenuItemBody = z.infer<typeof MenuItemBody>;

export const MenuCategoryBody = z.object({ name: z.string().trim().min(1).max(60) });

export const BulkEditBody = z.object({
  /** The prices to store, as previewed. `updatedAt` as loaded: a dish changed since then stops the whole save. */
  items: z.array(z.object({
    id: Id,
    updatedAt: z.iso.datetime({ offset: true }),
    price: Price.optional(),
    takeawayPrice: Price.nullable().optional(),
    deliveryPrice: Price.nullable().optional(),
  })).min(1).max(1000),
  /** The same for every dish; what is left out stays as it is. */
  set: MenuItemBody.pick({ categoryId: true, stationKey: true, active: true }).partial().default({}),
}).refine((b) => Object.keys(b.set).length > 0 || b.items.every((i) => i.price !== undefined || i.takeawayPrice !== undefined || i.deliveryPrice !== undefined),
  { error: "ยังไม่ได้เลือกว่าจะแก้อะไร", path: ["set"] });
export type BulkEditBody = z.input<typeof BulkEditBody>;

const Clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "เวลาไม่ถูกต้อง");
export const MenuTimeParams = TenantParams.extend({ timeId: Id });
export const MenuTimeBody = z.object({
  name: z.string().trim().min(1).max(60),
  days: z.array(z.number().int().min(1).max(7)).min(1, "เลือกอย่างน้อย 1 วัน").max(7),
  start: Clock,
  /** At or before `start`: until that time the next day (equal: the whole day). */
  end: Clock,
  categoryIds: z.array(Id).max(200),
  itemIds: z.array(Id).max(1000),
}).refine((t) => t.categoryIds.length + t.itemIds.length > 0, { error: "เลือกหมวดหรือเมนูอย่างน้อย 1 อย่าง", path: ["categoryIds"] });
export type MenuTimeBody = z.infer<typeof MenuTimeBody>;

export interface MenuTime extends MenuTimeCover {
  id: string;
  name: string;
}

export interface MenuEditorItem extends MenuItemBody {
  id: string;
  updatedAt: string;
  /** Some branch has its own price, which a change here doesn't touch. */
  branchPrice: boolean;
  description: string | null;
  imageUrl: string | null;
  /** Has a photo of our own to remove (not a link from the previous POS). */
  hasUpload: boolean;
}
export interface MenuEditorData {
  categories: Array<{ id: string; name: string }>;
  /** Station keys used at any branch (each branch decides where they print). */
  stations: Array<{ key: string; name: string }>;
  items: MenuEditorItem[];
  times: MenuTime[];
}
