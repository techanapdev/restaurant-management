import { z } from "zod";
import { Id } from "@/lib/schemas";

export const TenantParams = z.object({ tenantId: Id });

/** action: opens a working screen (POS, tables); page: a settings or report page; dish: a menu item; shop: another shop or branch. */
export type SearchKind = "action" | "page" | "dish" | "shop";

export interface SearchEntry {
  /** Unique within one index. */
  id: string;
  kind: SearchKind;
  title: string;
  href: string;
  /** Where it lives: the branch, the menu group, "ปิดขาย". Shown small and searchable. */
  context?: string;
  /** Other words people type for it. */
  keywords?: string[];
}

export interface SearchIndex {
  entries: SearchEntry[];
}
