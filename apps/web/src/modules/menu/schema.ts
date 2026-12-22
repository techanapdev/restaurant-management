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
