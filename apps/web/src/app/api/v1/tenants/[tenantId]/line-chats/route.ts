import { route } from "@/lib/api/route";
import { ChatBody, TenantParams } from "@/modules/line-reports/schema";
import { saveChat } from "@/modules/line-reports/server/chat-service";

/** PUT /api/v1/tenants/:tenantId/line-chats — add or change who gets the reports (owner). */
export const PUT = route({ params: TenantParams, body: ChatBody }, ({ supabase, params, body }) => saveChat(supabase, params.tenantId, body));
