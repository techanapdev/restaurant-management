import { route } from "@/lib/api/route";
import { ChatParams } from "@/modules/line-reports/schema";
import { renewCode } from "@/modules/line-reports/server/chat-service";

/** POST /api/v1/line-chats/:chatId/code — a fresh link code; the chat linked before is cut off (owner). */
export const POST = route({ params: ChatParams }, ({ supabase, params }) => renewCode(supabase, params.chatId));
