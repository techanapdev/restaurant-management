import { z } from "zod";
import { route } from "@/lib/api/route";
import { Id } from "@/lib/schemas";
import { UpdateItemBody } from "@/modules/kitchen/schema";
import { updateItemStatus } from "@/modules/kitchen/server/kitchen-service";

/** PATCH /api/v1/order-items/:itemId — bump kitchen status or void. */
export const PATCH = route({ params: z.object({ itemId: Id }), body: UpdateItemBody }, ({ supabase, params, body }) =>
  updateItemStatus(supabase, params.itemId, body),
);
