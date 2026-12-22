import { z } from "zod";
import { Id } from "@/lib/schemas";

export const MenuItemParams = z.object({ itemId: Id });

/** Path of an uploaded photo: <tenant>/<item>/<file>.webp (checked again by the database). */
export const MenuImageBody = z.object({ path: z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,80}$/) });
export type MenuImageBody = z.infer<typeof MenuImageBody>;

export interface MenuPhotoItem {
  id: string;
  name: string;
  price: number;
  category: string | null;
  active: boolean;
  imageUrl: string | null;
  /** True when the photo was uploaded here (can be removed). */
  hasUpload: boolean;
}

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
