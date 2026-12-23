import { route } from "@/lib/api/route";
import { ChatParams } from "@/modules/line-reports/schema";
import { sendTest } from "@/modules/line-reports/server/report-service";

/** POST /api/v1/line-chats/:chatId/test — send today's numbers so far to the chat (owner). */
export const POST = route({ params: ChatParams }, ({ supabase, params }) => sendTest(supabase, params.chatId));
