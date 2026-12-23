import { route } from "@/lib/api/route";
import { CreatePartnerBody } from "@/modules/partners/schema";
import { createPartner } from "@/modules/partners/server/partner-service";

/** POST /api/v1/partners — add a partner (platform admins). */
export const POST = route({ body: CreatePartnerBody }, ({ supabase, body }) => createPartner(supabase, body.name));
