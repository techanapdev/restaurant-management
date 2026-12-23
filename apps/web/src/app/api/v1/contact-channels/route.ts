import { route } from "@/lib/api/route";
import { ContactChannelsBody } from "@/modules/contact/schema";
import { saveChannels } from "@/modules/contact/server/contact-service";

/** PUT /api/v1/contact-channels — how shops reach a partner (its members) or our team (platform admins). */
export const PUT = route({ body: ContactChannelsBody }, ({ supabase, body }) => saveChannels(supabase, body));
