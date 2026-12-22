import { SUPABASE_URL } from "@/lib/supabase/env";

/** Public link to a menu photo (bucket menu-images is public). */
export const menuImageUrl = (path: string) => `${SUPABASE_URL}/storage/v1/object/public/menu-images/${path}`;

/** The photo to show for a menu item: an uploaded one first, else a legacy link. */
export const menuItemImage = (row: { image_path: string | null; image_url: string | null }) =>
  row.image_path ? menuImageUrl(row.image_path) : row.image_url;
