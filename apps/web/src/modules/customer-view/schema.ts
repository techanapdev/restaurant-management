import { z } from "zod";
import { Id } from "@/lib/schemas";

export const CUSTOMER_PAGES = ["menu", "member", "booking"] as const;
export type CustomerPage = (typeof CUSTOMER_PAGES)[number];

export const PageParams = z.object({ tenantId: Id, branchId: Id, page: z.enum(CUSTOMER_PAGES) });
export const PartParams = z.object({ branchId: Id, part: z.enum(["menu", "orders", "promo"]) });
export const TableQuery = z.object({ tableId: Id });

export interface PreviewTable { id: string; label: string; seated: boolean }
