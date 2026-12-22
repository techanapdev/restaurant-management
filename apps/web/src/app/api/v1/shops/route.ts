import { route } from "@/lib/api/route";
import { CreateShopBody } from "@/modules/access/schema";
import { createShop } from "@/modules/access/server/setup-service";

/** POST /api/v1/shops — the setup team creates a shop and the owner's invitation. */
export const POST = route({ body: CreateShopBody }, ({ supabase, body }) => createShop(supabase, body));
